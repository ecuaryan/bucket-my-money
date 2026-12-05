import { describe, expect, it } from 'vitest'
import { bucketOverspentTotal, giveHeldBack, giveableFloat } from '@/lib/availableBalance'

describe('bucketOverspentTotal', () => {
  it('adds up only how far buckets are below $0', () => {
    expect(
      bucketOverspentTotal([
        { allocated_amount: 100 },
        { allocated_amount: '-40' },
        { allocated_amount: -0.1 },
        { allocated_amount: 0 },
      ]),
    ).toBeCloseTo(40.1)
    expect(bucketOverspentTotal([])).toBe(0)
  })
})

describe('giveableFloat', () => {
  it('takes overspent buckets off Unbucketed, in whole cents', () => {
    expect(giveableFloat(940, 40)).toBe(900)
    expect(giveableFloat(0.3, 0.1)).toBe(0.2)
    expect(giveableFloat(20, 50)).toBe(-30)
  })
})

describe('giveHeldBack', () => {
  it('is the part of a positive Unbucketed that overspends hold back', () => {
    expect(giveHeldBack(940, 40)).toBe(40)
    expect(giveHeldBack(20, 50)).toBe(20)
    expect(giveHeldBack(-10, 50)).toBe(0)
    expect(giveHeldBack(500, 0)).toBe(0)
  })
})
