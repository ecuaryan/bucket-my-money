import { describe, expect, it } from 'vitest'
import {
  budgetTotals,
  dollarsToCents,
  giftCostCents,
  parseTaxPercent,
  personTotals,
  taxMilliFromPercent,
  taxMilliToPercent,
  taxMilliToText,
  type GiftForMath,
} from './giftBudgetMath'

const SIX = 6000n

function gift(price: number | null, status: GiftForMath['status'] = 'bought', addTax = true): GiftForMath {
  return { priceCents: price === null ? null : BigInt(price), addTax, status }
}

describe('parseTaxPercent', () => {
  it('reads whole and fractional rates in thousandths of a percent', () => {
    expect(parseTaxPercent('6')).toBe(6000n)
    expect(parseTaxPercent('6%')).toBe(6000n)
    expect(parseTaxPercent('8.875')).toBe(8875n)
    expect(parseTaxPercent('.5')).toBe(500n)
    expect(parseTaxPercent('25')).toBe(25000n)
  })
  it('treats blank as no tax', () => {
    expect(parseTaxPercent('')).toBe(0n)
    expect(parseTaxPercent('  ')).toBe(0n)
  })
  it('rejects junk, a fourth decimal and anything over 25%', () => {
    expect(parseTaxPercent('abc')).toBeNull()
    expect(parseTaxPercent('6.1234')).toBeNull()
    expect(parseTaxPercent('25.001')).toBeNull()
    expect(parseTaxPercent('-6')).toBeNull()
  })
})

describe('tax rate round trips', () => {
  it('stored percent ↔ thousandths ↔ text', () => {
    expect(taxMilliFromPercent(6)).toBe(6000n)
    expect(taxMilliFromPercent('8.875')).toBe(8875n)
    expect(taxMilliFromPercent(null)).toBe(0n)
    expect(taxMilliToText(6000n)).toBe('6')
    expect(taxMilliToText(8875n)).toBe('8.875')
    expect(taxMilliToText(6500n)).toBe('6.5')
    expect(taxMilliToText(0n)).toBe('0')
    expect(taxMilliToPercent(8875n)).toBe(8.875)
  })
})

describe('giftCostCents', () => {
  it('matches the spreadsheet’s =price*1.06, rounded to the cent', () => {
    expect(giftCostCents(1199n, true, SIX)).toBe(1271n) // =(6.99+5)*1.06 → $12.71
    expect(giftCostCents(4499n, true, SIX)).toBe(4769n) // busy board $47.69
    expect(giftCostCents(399n, true, SIX)).toBe(423n) // thinking putty $4.23
    expect(giftCostCents(159n, true, SIX)).toBe(169n) // bueno bar $1.69
  })
  it('rounds half up', () => {
    // $0.25 × 6% = 1.5¢ → 2¢
    expect(giftCostCents(25n, true, SIX)).toBe(27n)
    // $0.24 × 6% = 1.44¢ → 1¢
    expect(giftCostCents(24n, true, SIX)).toBe(25n)
  })
  it('skips tax when the gift opts out or the budget has no rate', () => {
    expect(giftCostCents(4118n, false, SIX)).toBe(4118n)
    expect(giftCostCents(4118n, true, 0n)).toBe(4118n)
  })
  it('costs nothing without a price', () => {
    expect(giftCostCents(null, true, SIX)).toBe(0n)
    expect(giftCostCents(0n, true, SIX)).toBe(0n)
  })
})

describe('personTotals', () => {
  it('counts every priced gift against the budget, any status', () => {
    const t = personTotals(15000n, [gift(4118, 'return', false), gift(5034, 'bought', false), gift(3020, 'to_buy', false)], 0n)
    expect(t).toEqual({ budgetCents: 15000n, giftsCents: 12172n, leftCents: 2828n })
  })
  it('goes negative when over budget', () => {
    expect(personTotals(20000n, [gift(20500, 'bought', false)], 0n).leftCents).toBe(-500n)
  })
  it('an unpriced gift costs nothing; an empty list leaves the whole budget', () => {
    expect(personTotals(15000n, [gift(null)], SIX)).toEqual({ budgetCents: 15000n, giftsCents: 0n, leftCents: 15000n })
  })
})

describe('budgetTotals', () => {
  it('sums the people', () => {
    const over = personTotals(10000n, [gift(15000, 'bought', false)], 0n)
    const under = personTotals(10000n, [gift(2000, 'bought', false)], 0n)
    expect(budgetTotals([over, under])).toEqual({ budgetCents: 20000n, giftsCents: 17000n, leftCents: 3000n })
  })
})

describe('dollarsToCents', () => {
  it('rounds a stored dollar balance to whole cents', () => {
    expect(dollarsToCents(1550)).toBe(155000n)
    expect(dollarsToCents('12.71')).toBe(1271n)
    expect(dollarsToCents(-3.5)).toBe(-350n)
    expect(dollarsToCents(null)).toBe(0n)
  })
})
