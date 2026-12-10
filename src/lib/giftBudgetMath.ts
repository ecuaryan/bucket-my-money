/**
 * Gift budget math (docs/GIFT_BUDGETS.md § Math). Pure: no React, no Supabase.
 * Money is integer cents as BigInt; a sales tax rate is integer thousandths of
 * a percent (6% = 6000n, 8.875% = 8875n), so nothing is ever a float.
 */

/**
 * Bought is the plain state (we have it): rows show no chip for it, like a
 * white cell in the old sheet. The others are the exceptions worth a chip.
 * Wrapped isn't a status: a tag # means it's wrapped (migration 131).
 */
export type GiftStatus = 'to_buy' | 'ordered' | 'bought' | 'return'

/** The gift sheet's order: the plain state first, then the exceptions. */
export const GIFT_STATUSES: readonly GiftStatus[] = ['bought', 'to_buy', 'ordered', 'return']

/** Statuses that get a chip on the row and a filter (every one but Bought), in order. */
export const GIFT_FLAGGED_STATUSES: readonly GiftStatus[] = ['to_buy', 'ordered', 'return']

/** A gift added with no status chosen is one already bought (most are added after buying). */
export const DEFAULT_GIFT_STATUS: GiftStatus = 'bought'

/** Statuses whose money is already out the door (a return counts until it's refunded and deleted). */
const PAID_STATUSES: ReadonlySet<GiftStatus> = new Set(['ordered', 'bought', 'return'])

export function isGiftStatus(value: string): value is GiftStatus {
  return (GIFT_STATUSES as readonly string[]).includes(value)
}

/** Highest sales tax rate (gift_budgets check in migration 130): 25%. */
export const MAX_TAX_MILLI = 25_000n

const TAX_INPUT = /^\d*(\.\d{0,3})?$/

/** Typed rate ("6", "8.875%") to thousandths of a percent; null if invalid or over 25%. Blank is 0. */
export function parseTaxPercent(input: string): bigint | null {
  const text = input.replace(/[%\s]/g, '')
  if (text === '' || text === '.') return 0n
  if (!TAX_INPUT.test(text)) return null
  const [whole = '', fraction = ''] = text.split('.')
  const milli = BigInt(whole || '0') * 1000n + BigInt((fraction + '000').slice(0, 3))
  return milli <= MAX_TAX_MILLI ? milli : null
}

/** The stored numeric(5,3) rate (6, 8.875) as thousandths of a percent. */
export function taxMilliFromPercent(percent: number | string | null | undefined): bigint {
  const n = Number(percent ?? 0)
  if (!Number.isFinite(n) || n <= 0) return 0n
  return BigInt(Math.round(n * 1000))
}

/** Thousandths of a percent as input/display text: 6000n → "6", 8875n → "8.875". */
export function taxMilliToText(milli: bigint): string {
  const whole = milli / 1000n
  const fraction = (milli % 1000n).toString().padStart(3, '0').replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : `${whole}`
}

/** The numeric(5,3) value to store: 8875n → 8.875 (exact in a double at 3 decimals). */
export function taxMilliToPercent(milli: bigint): number {
  return Number(milli) / 1000
}

/**
 * What one gift costs: its price plus sales tax, rounded half up to the cent
 * (a receipt's rounding), or 0 when it has no price yet.
 */
export function giftCostCents(priceCents: bigint | null, addTax: boolean, taxMilli: bigint): bigint {
  if (priceCents === null || priceCents <= 0n) return 0n
  if (!addTax || taxMilli <= 0n) return priceCents
  // price × rate / 100,000 (percent and thousandths), rounded half up; never negative.
  const tax = (priceCents * taxMilli * 2n + 100_000n) / 200_000n
  return priceCents + tax
}

export interface GiftForMath {
  priceCents: bigint | null
  addTax: boolean
  status: GiftStatus
}

export interface PersonTotals {
  budgetCents: bigint
  /** Every priced gift, any status (the sheet's Total). */
  giftsCents: bigint
  /** Budget − Gifts; negative when over. */
  leftCents: bigint
  /** Gifts already paid for (ordered, bought, return). */
  paidCents: bigint
  /** Money this person still needs from the bucket, never below 0. */
  stillToSpendCents: bigint
}

function max(a: bigint, b: bigint): bigint {
  return a > b ? a : b
}

export function personTotals(budgetCents: bigint, gifts: readonly GiftForMath[], taxMilli: bigint): PersonTotals {
  let giftsCents = 0n
  let paidCents = 0n
  let toBuyCents = 0n
  for (const gift of gifts) {
    const cost = giftCostCents(gift.priceCents, gift.addTax, taxMilli)
    giftsCents += cost
    if (PAID_STATUSES.has(gift.status)) paidCents += cost
    else toBuyCents += cost
  }
  return {
    budgetCents,
    giftsCents,
    leftCents: budgetCents - giftsCents,
    paidCents,
    // The rest of the budget stays set aside, or more if what's still to buy
    // already runs past it.
    stillToSpendCents: max(max(budgetCents - paidCents, toBuyCents), 0n),
  }
}

export interface BudgetTotals {
  budgetCents: bigint
  giftsCents: bigint
  leftCents: bigint
  /** Summed per person: one person's leftover can't pay for another's overspend. */
  stillToSpendCents: bigint
}

export function budgetTotals(people: readonly PersonTotals[]): BudgetTotals {
  const totals: BudgetTotals = { budgetCents: 0n, giftsCents: 0n, leftCents: 0n, stillToSpendCents: 0n }
  for (const p of people) {
    totals.budgetCents += p.budgetCents
    totals.giftsCents += p.giftsCents
    totals.stillToSpendCents += p.stillToSpendCents
  }
  totals.leftCents = totals.budgetCents - totals.giftsCents
  return totals
}

/**
 * What can come out of the bucket now to cover gifts already paid for: its
 * balance less what's still to spend. Negative means the bucket is short.
 */
export function readyToMoveCents(bucketCents: bigint, stillToSpendCents: bigint): bigint {
  return bucketCents - stillToSpendCents
}

/** A bucket's balance (dollars from the database) in whole cents. */
export function dollarsToCents(amount: number | string | null | undefined): bigint {
  const n = Number(amount ?? 0)
  return Number.isFinite(n) ? BigInt(Math.round(n * 100)) : 0n
}
