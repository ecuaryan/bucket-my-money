import { describe, expect, it } from 'vitest'
import { formatMoney } from '@/lib/formatMoney'
import { historyTrailFitWidth } from '@/features/history/historyTrailFit'

const side = (before: number | null, after: number | null) => ({
  label: 'x',
  delta: 0,
  before,
  after,
})

/** Resolve "max(Ach + Brem, Cch + Drem)" at the app's trail size (1ch ≈ 7.5px). */
function px(width: string): number {
  const parts = [...width.matchAll(/([\d.]+)ch \+ ([\d.]+)rem/g)]
  return Math.max(...parts.map((m) => Number(m[1]) * 7.5 + Number(m[2]) * 16))
}

/** Row width inside a History card on a phone this wide. */
const row = (viewport: number) => viewport - 64

describe('historyTrailFitWidth', () => {
  it('keeps everyday amounts on one line on a phone', () => {
    expect(px(historyTrailFitWidth([side(635, 630), side(-30, -25)], 5))).toBeLessThan(row(360))
    expect(px(historyTrailFitWidth([side(123.45, 23.45), side(80, 180)], 100))).toBeLessThan(
      row(390),
    )
  })

  it('stacks amounts too long for a phone', () => {
    expect(
      px(historyTrailFitWidth([side(12345.67, 11345.67), side(0, 1000)], 1000)),
    ).toBeGreaterThan(row(390))
  })

  it('never needs less room than the hidden amounts', () => {
    expect(px(historyTrailFitWidth([side(5, 0), side(0, 5)], 5))).toBe(
      px(historyTrailFitWidth([side(9, 1), side(1, 9)], 8)),
    )
  })

  it('needs room only for what a toast shows', () => {
    const sides = [side(630, 625), side(-25, -20)]
    const toast = px(historyTrailFitWidth(sides, 5, (n) => formatMoney(n)))
    expect(toast).toBeLessThan(275) // the toast's row on a 390px phone
    expect(toast).toBeLessThan(px(historyTrailFitWidth(sides, 5)))
  })

  it('ignores a side with unknown balances', () => {
    expect(historyTrailFitWidth([side(null, null), side(50, 40)], 10)).toBe(
      historyTrailFitWidth([side(50, 40), side(50, 40)], 10),
    )
  })
})
