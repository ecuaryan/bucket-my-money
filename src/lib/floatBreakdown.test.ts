import { describe, expect, it } from 'vitest'
import type { BucketsBalanceBreakdown } from '@/lib/availableBalance'
import {
  buildFloatLines,
  formatBucketsHeaderSubtitle,
  formatFloatCashSubtext,
  formatFloatSummary,
  floatHeroTiles,
  floatMathRows,
  floatSummary,
  mayBeCardPaymentLag,
} from '@/lib/floatBreakdown'

const fmt = (n: number) => `$${n.toFixed(2)}`

function adultBreakdown(
  overrides: Partial<BucketsBalanceBreakdown> = {},
): BucketsBalanceBreakdown {
  const totalCash = overrides.totalCash ?? 1000
  const bankCash = overrides.bankCash ?? totalCash
  const manualCash = overrides.manualCash ?? 0
  return {
    float: 100,
    totalCash,
    bankCash,
    manualCash,
    cardDebt: 0,
    cardPendingPayments: 0,
    bucketAllocated: 500,
    childrenSetAside: 50,
    children: [
      { memberId: 'c1', name: 'Adri', amount: 30 },
      { memberId: 'c2', name: 'Jake', amount: 20 },
    ],
    bankLastSyncedAt: null,
    hasLinkedBank: false,
    ...overrides,
  }
}

describe('buildFloatLines', () => {
  it('builds adult lines with grouped children subtotal', () => {
    const lines = buildFloatLines(adultBreakdown(), {
      isChild: false,
      cashAccountsCount: 3,
      bankAccountsCount: 3,
      manualAccountsCount: 0,
      childTotal: 0,
    })
    expect(lines.map((l) => l.label)).toEqual([
      'Linked cash (3 accounts)',
      'Allocated to buckets',
      'Set aside for kids',
      'Adri',
      'Jake',
    ])
    expect(lines[2].amount).toBe(50)
    expect(lines[3].indent).toBe(true)
    expect(lines[4].indent).toBe(true)
  })

  it('omits children subtotal when there are no children', () => {
    const lines = buildFloatLines(
      adultBreakdown({ children: [], childrenSetAside: 0 }),
      { isChild: false, cashAccountsCount: 1, bankAccountsCount: 1, manualAccountsCount: 0, childTotal: 0 },
    )
    expect(lines.map((l) => l.label)).toEqual([
      'Linked cash (1 account)',
      'Allocated to buckets',
    ])
  })

  it('splits bank and manual cash when both are present', () => {
    const lines = buildFloatLines(
      adultBreakdown({ totalCash: 5000, bankCash: 3000, manualCash: 2000 }),
      {
        isChild: false,
        cashAccountsCount: 3,
        bankAccountsCount: 2,
        manualAccountsCount: 1,
        childTotal: 0,
      },
    )
    expect(lines.map((l) => l.label)).toEqual([
      'Linked cash (2 accounts)',
      'Manual cash',
      'Allocated to buckets',
      'Set aside for kids',
      'Adri',
      'Jake',
    ])
  })

  it('labels manual-only cash as plain "Cash"', () => {
    const lines = buildFloatLines(
      adultBreakdown({
        totalCash: 1100,
        bankCash: 0,
        manualCash: 1100,
        children: [],
        childrenSetAside: 0,
      }),
      {
        isChild: false,
        cashAccountsCount: 2,
        bankAccountsCount: 0,
        manualAccountsCount: 2,
        childTotal: 0,
      },
    )
    expect(lines.map((l) => l.label)).toEqual([
      'Cash (2 sources)',
      'Allocated to buckets',
    ])
  })

  it('subtracts credit cards between cash and allocations', () => {
    const lines = buildFloatLines(
      adultBreakdown({ cardDebt: 1200, children: [], childrenSetAside: 0 }),
      {
        isChild: false,
        cashAccountsCount: 1,
        bankAccountsCount: 1,
        manualAccountsCount: 0,
        childTotal: 0,
      },
    )
    expect(lines.map((l) => l.label)).toEqual([
      'Linked cash (1 account)',
      'Credit cards',
      'Allocated to buckets',
    ])
    const cardLine = lines[1]
    expect(cardLine.amount).toBe(1200)
    expect(cardLine.kind).toBe('subtract')
  })

  it('omits allocated line when bucketAllocated is zero', () => {
    const lines = buildFloatLines(
      adultBreakdown({ bucketAllocated: 0 }),
      { isChild: false, cashAccountsCount: 0, bankAccountsCount: 0, manualAccountsCount: 0, childTotal: 0 },
    )
    expect(lines.some((l) => l.label === 'Allocated to buckets')).toBe(false)
  })

  it('builds child lines', () => {
    const lines = buildFloatLines(
      adultBreakdown({ bucketAllocated: 25 }),
      { isChild: true, cashAccountsCount: 0, bankAccountsCount: 0, manualAccountsCount: 0, childTotal: 100 },
    )
    expect(lines.map((l) => l.label)).toEqual([
      'Total balance',
      'In your buckets',
    ])
  })

  it('lists zero-balance children on the adult breakdown', () => {
    const lines = buildFloatLines(
      adultBreakdown({
        childrenSetAside: 0,
        children: [
          { memberId: 'c1', name: 'Adri', amount: 0 },
          { memberId: 'c2', name: 'Jake', amount: 0 },
        ],
      }),
      {
        isChild: false,
        cashAccountsCount: 1,
        bankAccountsCount: 1,
        manualAccountsCount: 0,
        childTotal: 0,
      },
    )
    expect(lines.map((l) => l.label)).toEqual([
      'Linked cash (1 account)',
      'Allocated to buckets',
      'Set aside for kids',
      'Adri',
      'Jake',
    ])
    expect(lines[2].amount).toBe(0)
    expect(lines[3].amount).toBe(0)
    expect(lines[4].amount).toBe(0)
  })
})

describe('floatSummary', () => {
  it('formats adult linked cash with account count', () => {
    const summary = floatSummary(adultBreakdown(), {
      isChild: false,
      cashAccountsCount: 14,
      bankAccountsCount: 14,
      manualAccountsCount: 0,
      childTotal: 0,
    })
    expect(summary).not.toBeNull()
    expect(formatFloatSummary(summary!, fmt)).toBe(
      '$1000.00 across 14 money sources',
    )
  })

  it('formats child total balance', () => {
    const summary = floatSummary(adultBreakdown(), {
      isChild: true,
      cashAccountsCount: 0,
      bankAccountsCount: 0,
      manualAccountsCount: 0,
      childTotal: 75,
    })
    expect(formatFloatSummary(summary!, fmt)).toBe('Total balance: $75.00')
  })

  it('summarizes manual-only cash without "linked"', () => {
    const summary = floatSummary(
      adultBreakdown({ totalCash: 1100, bankCash: 0, manualCash: 1100 }),
      {
        isChild: false,
        cashAccountsCount: 2,
        bankAccountsCount: 0,
        manualAccountsCount: 2,
        childTotal: 0,
      },
    )
    expect(formatFloatSummary(summary!, fmt)).toBe(
      '$1100.00 across 2 money sources',
    )
  })

  it('summarizes a single money source with count', () => {
    const summary = floatSummary(
      adultBreakdown({ totalCash: 1000, bankCash: 0, manualCash: 1000 }),
      {
        isChild: false,
        cashAccountsCount: 1,
        bankAccountsCount: 0,
        manualAccountsCount: 1,
        childTotal: 0,
      },
    )
    expect(formatFloatSummary(summary!, fmt)).toBe(
      '$1000.00 across 1 money source',
    )
  })

  it('summarizes mixed linked and manual sources with total count', () => {
    const summary = floatSummary(
      adultBreakdown({ totalCash: 5000, bankCash: 3000, manualCash: 2000 }),
      {
        isChild: false,
        cashAccountsCount: 3,
        bankAccountsCount: 2,
        manualAccountsCount: 1,
        childTotal: 0,
      },
    )
    expect(formatFloatSummary(summary!, fmt)).toBe(
      '$5000.00 across 3 money sources',
    )
  })
})

describe('formatFloatCashSubtext', () => {
  it('formats mixed linked and manual cash for adults', () => {
    const text = formatFloatCashSubtext(
      adultBreakdown({ totalCash: 5000, bankCash: 3000, manualCash: 2000 }),
      {
        isChild: false,
        cashAccountsCount: 3,
        bankAccountsCount: 2,
        manualAccountsCount: 1,
        childTotal: 0,
      },
      fmt,
    )
    expect(text).toBe('$3000.00 linked · $2000.00 manual')
  })

  it('appends the card clause when the household owes on cards', () => {
    const text = formatFloatCashSubtext(
      adultBreakdown({ totalCash: 5000, bankCash: 3000, manualCash: 2000, cardDebt: 1200 }),
      {
        isChild: false,
        cashAccountsCount: 3,
        bankAccountsCount: 2,
        manualAccountsCount: 1,
        childTotal: 0,
      },
      fmt,
    )
    expect(text).toBe('$3000.00 linked · $2000.00 manual · $1200.00 owed on cards')
  })

  it('says so when a card payment is already in progress', () => {
    const text = formatFloatCashSubtext(
      adultBreakdown({
        totalCash: 5000,
        bankCash: 5000,
        manualCash: 0,
        cardDebt: 900,
        cardPendingPayments: 300,
      }),
      {
        isChild: false,
        cashAccountsCount: 2,
        bankAccountsCount: 2,
        manualAccountsCount: 0,
        childTotal: 0,
      },
      fmt,
    )
    expect(text).toBe(
      '$5000.00 across 2 money sources · $900.00 owed on cards after pending $300.00 payment',
    )
  })

  it('appends the card clause to a single-source summary', () => {
    const text = formatFloatCashSubtext(
      adultBreakdown({ totalCash: 5000, bankCash: 5000, manualCash: 0, cardDebt: 850 }),
      {
        isChild: false,
        cashAccountsCount: 2,
        bankAccountsCount: 2,
        manualAccountsCount: 0,
        childTotal: 0,
      },
      fmt,
    )
    expect(text).toBe('$5000.00 across 2 money sources · $850.00 owed on cards')
  })

  it('formats child linked account subtext', () => {
    const text = formatFloatCashSubtext(
      adultBreakdown({ bankCash: 130.7, totalCash: 130.7 }),
      {
        isChild: true,
        cashAccountsCount: 1,
        bankAccountsCount: 1,
        manualAccountsCount: 0,
        childTotal: 130.7,
      },
      fmt,
    )
    expect(text).toBe('$130.70 across linked account')
  })
})

describe('formatBucketsHeaderSubtitle', () => {
  it('shows count only when nothing is allocated', () => {
    expect(formatBucketsHeaderSubtitle(3, 0, fmt)).toBe('3 buckets')
  })

  it('appends a net-negative total (buckets below $0)', () => {
    expect(formatBucketsHeaderSubtitle(2, -20, fmt)).toBe(
      '2 buckets · $-20.00 allocated',
    )
  })

  it('appends allocated total when positive', () => {
    expect(formatBucketsHeaderSubtitle(31, 50825.3, fmt)).toBe(
      '31 buckets · $50825.30 allocated',
    )
  })
})

describe('mayBeCardPaymentLag', () => {
  const cards = { cardDebt: 2000, cardPendingPayments: 0 }

  it('is true when red, a card is counted, and the shortfall fits within the card debt', () => {
    expect(mayBeCardPaymentLag(-307.06, cards)).toBe(true)
    expect(mayBeCardPaymentLag(-2000, cards)).toBe(true)
  })

  it('is false when Unbucketed is not negative', () => {
    expect(mayBeCardPaymentLag(0, cards)).toBe(false)
    expect(mayBeCardPaymentLag(150, cards)).toBe(false)
  })

  it('is false without a card', () => {
    expect(mayBeCardPaymentLag(-307.06, { cardDebt: 0, cardPendingPayments: 0 })).toBe(false)
  })

  it('is false when the shortfall is bigger than the card debt (over-bucketed, not a payment)', () => {
    expect(mayBeCardPaymentLag(-2000.01, cards)).toBe(false)
  })

  it('is false when a payment is already being counted as paid', () => {
    expect(mayBeCardPaymentLag(-307.06, { cardDebt: 2000, cardPendingPayments: 500 })).toBe(false)
  })
})

describe('floatHeroTiles', () => {
  const opts = {
    isChild: false,
    cashAccountsCount: 3,
    bankAccountsCount: 2,
    manualAccountsCount: 1,
    childTotal: 0,
  }

  it('splits cash and card debt, with the linked/manual split as a caption', () => {
    const tiles = floatHeroTiles(
      adultBreakdown({ totalCash: 1000, bankCash: 600, manualCash: 400, cardDebt: 250 }),
      opts,
      fmt,
    )
    expect(tiles?.cash).toEqual({
      label: 'Total balance',
      value: '$1000.00',
      caption: '$600.00 linked · $400.00 manual',
    })
    expect(tiles?.cards).toEqual({
      label: 'Owed on cards',
      value: '$250.00',
      caption: null,
    })
  })

  it('falls back to the source count and notes a pending card payment', () => {
    const tiles = floatHeroTiles(
      adultBreakdown({ totalCash: 1000, bankCash: 1000, cardDebt: 250, cardPendingPayments: 40 }),
      opts,
      fmt,
    )
    expect(tiles?.cash.caption).toBe('across 3 money sources')
    expect(tiles?.cards?.caption).toBe('after $40.00 pending payment')
  })

  it('shows only the balance tile when no cards are owed', () => {
    const tiles = floatHeroTiles(adultBreakdown({ cardDebt: 0 }), opts, fmt)
    expect(tiles?.cash.value).toBe('$1000.00')
    expect(tiles?.cards).toBeNull()
  })

  it('is null when an adult has no cash', () => {
    expect(
      floatHeroTiles(adultBreakdown({ totalCash: 0, bankCash: 0, cardDebt: 50 }), opts, fmt),
    ).toBeNull()
  })

  it('gives a child the same balance tile, with the linked-account caption', () => {
    const kid = { ...opts, isChild: true, childTotal: 700, bankAccountsCount: 1 }
    const tiles = floatHeroTiles(adultBreakdown({ bankCash: 700, totalCash: 700 }), kid, fmt)
    expect(tiles?.cash).toEqual({
      label: 'Total balance',
      value: '$700.00',
      caption: '$700.00 across linked account',
    })
    expect(tiles?.cards).toBeNull()
    expect(floatHeroTiles(adultBreakdown(), { ...kid, childTotal: 0 }, fmt)).toBeNull()
  })
})

describe('floatMathRows', () => {
  const opts = {
    isChild: false,
    cashAccountsCount: 3,
    bankAccountsCount: 3,
    manualAccountsCount: 0,
    childTotal: 0,
  }

  it('spells out total, buckets, kids and cards down to Unbucketed', () => {
    const rows = floatMathRows(
      adultBreakdown({ totalCash: 1000, bankCash: 1000, cardDebt: 250, cardPendingPayments: 40, float: 100 }),
      opts,
      fmt,
    )
    expect(rows?.map((r) => [r.label, r.value, r.kind])).toEqual([
      ['Total balance', '$1000.00', 'start'],
      ['In buckets', '$500.00', 'minus'],
      ['Set aside for kids', '$50.00', 'minus'],
      ['Adri', '$30.00', 'minus'],
      ['Jake', '$20.00', 'minus'],
      ['Owed on cards', '$250.00', 'minus'],
      ['Unbucketed', '$100.00', 'result'],
    ])
    expect(rows?.find((r) => r.key === 'cards')?.note).toBe('after $40.00 pending payment')
    expect(rows?.filter((r) => r.indent).length).toBe(2)
  })

  it('lists overspent buckets apart: held comes off, the shortfall adds back', () => {
    const rows = floatMathRows(
      adultBreakdown({
        totalCash: 1000,
        bankCash: 1000,
        // Groceries 300, Dining -20 → net 280.
        bucketAllocated: 280,
        childrenSetAside: 0,
        children: [],
        float: 720,
      }),
      { ...opts, bucketOverspent: 20 },
      fmt,
    )
    expect(rows?.map((r) => [r.label, r.value, r.kind])).toEqual([
      ['Total balance', '$1000.00', 'start'],
      ['In buckets', '$300.00', 'minus'],
      ['Overspent buckets', '$20.00', 'plus'],
      ['Unbucketed', '$720.00', 'result'],
    ])
  })

  it('shows only the overspent row when no bucket holds money', () => {
    const rows = floatMathRows(
      adultBreakdown({
        totalCash: 1000,
        bankCash: 1000,
        bucketAllocated: -1,
        childrenSetAside: 0,
        children: [],
        float: 1001,
      }),
      { ...opts, bucketOverspent: 1 },
      fmt,
    )
    expect(rows?.map((r) => [r.label, r.value, r.kind])).toEqual([
      ['Total balance', '$1000.00', 'start'],
      ['Overspent buckets', '$1.00', 'plus'],
      ['Unbucketed', '$1001.00', 'result'],
    ])
  })

  it('adds buckets back when they net below $0, so the math still adds up', () => {
    const rows = floatMathRows(
      adultBreakdown({
        totalCash: 100,
        bankCash: 100,
        bucketAllocated: -20,
        childrenSetAside: 0,
        children: [],
        cardDebt: 0,
        float: 120,
      }),
      opts,
      fmt,
    )
    expect(rows?.map((r) => [r.label, r.value, r.kind])).toEqual([
      ['Total balance', '$100.00', 'start'],
      ['In buckets', '$20.00', 'plus'],
      ['Unbucketed', '$120.00', 'result'],
    ])
  })

  it('lists a kid with nothing set aside as $0 instead of dropping them', () => {
    const rows = floatMathRows(
      adultBreakdown({
        childrenSetAside: 30,
        children: [
          { memberId: 'c1', name: 'Adri', amount: 30 },
          { memberId: 'c2', name: 'T', amount: 0 },
        ],
      }),
      opts,
      fmt,
    )
    expect(rows?.filter((r) => r.indent).map((r) => [r.label, r.value])).toEqual([
      ['Adri', '$30.00'],
      ['T', '$0.00'],
    ])
    expect(rows?.find((r) => r.key === 'kids')?.value).toBe('$30.00')
  })

  it('skips lines that are zero and is null when nothing is taken out', () => {
    const rows = floatMathRows(
      adultBreakdown({ bucketAllocated: 0, children: [], childrenSetAside: 0, cardDebt: 0 }),
      opts,
      fmt,
    )
    expect(rows).toBeNull()
  })

  it('is null with no cash to start from', () => {
    expect(floatMathRows(adultBreakdown({ totalCash: 0, bankCash: 0 }), opts, fmt)).toBeNull()
  })

  it('gives a child total, their buckets and Unbucketed only', () => {
    const rows = floatMathRows(
      adultBreakdown({ children: [], childrenSetAside: 0, bucketAllocated: 300, float: 700 }),
      { ...opts, isChild: true, childTotal: 1000 },
      fmt,
    )
    expect(rows?.map((r) => [r.label, r.value])).toEqual([
      ['Total balance', '$1000.00'],
      ['In your buckets', '$300.00'],
      ['Unbucketed', '$700.00'],
    ])
  })
})
