import { describe, expect, it } from 'vitest'
import type { PlanAmount, PlanSection, PlanUnit } from '@/lib/planMath'
import {
  EMPTY_PLAN_DRAFT,
  planDraftChangedIds,
  planDraftChanges,
  planLinesWithDraft,
  samePlanAmount,
  withDraftAmount,
  type PlanDraft,
} from './planDraft'

type Line = { id: string; section: PlanSection } & PlanAmount

const money = (unit: Exclude<PlanUnit, 'percent'>, cents: number): PlanAmount => ({
  unit,
  amountCents: BigInt(cents),
  percentBp: null,
})
const percent = (bp: number): PlanAmount => ({ unit: 'percent', amountCents: null, percentBp: BigInt(bp) })
const line = (id: string, section: PlanSection, amount: PlanAmount): Line => ({ id, section, ...amount })

// $120,000 a year; 10% to a 401(k); rent; groceries.
const LINES: Line[] = [
  line('pay', 'income', money('year', 12_000_000)),
  line('k401', 'withheld', percent(1000)),
  line('rent', 'bills', money('month', 200_000)),
  line('food', 'buckets', money('month', 80_000)),
]

const draftOf = (entries: [string, PlanAmount][]): PlanDraft => new Map(entries)

describe('samePlanAmount', () => {
  it('matches money by its yearly amount, whatever column it was typed in', () => {
    expect(samePlanAmount(money('month', 10_000), money('year', 120_000))).toBe(true)
    expect(samePlanAmount(money('week', 10_000), money('two_weeks', 20_000))).toBe(true)
    expect(samePlanAmount(money('month', 10_000), money('year', 120_001))).toBe(false)
  })

  it('matches a percent only to the same percent', () => {
    expect(samePlanAmount(percent(1000), percent(1000))).toBe(true)
    expect(samePlanAmount(percent(1000), percent(1001))).toBe(false)
    // A percent follows income; money doesn't, even at the same dollars today.
    expect(samePlanAmount(percent(1000), money('year', 1_200_000))).toBe(false)
  })
})

describe('planLinesWithDraft', () => {
  it('swaps in drafted amounts and keeps every other line as it is', () => {
    const lines = planLinesWithDraft(LINES, draftOf([['food', money('month', 90_000)]]))
    expect(lines.find((l) => l.id === 'food')).toMatchObject({ unit: 'month', amountCents: 90_000n })
    expect(lines.find((l) => l.id === 'rent')).toBe(LINES[2])
  })

  it('takes a unit switch whole: a money line drafted as a percent loses its cents', () => {
    const [, , rent] = planLinesWithDraft(LINES, draftOf([['rent', percent(2000)]]))
    expect(rent).toMatchObject({ unit: 'percent', percentBp: 2000n, amountCents: null })
  })

  it('ignores draft entries for lines no longer on the plan', () => {
    expect(planLinesWithDraft(LINES, draftOf([['gone', money('month', 1)]]))).toEqual(LINES)
  })
})

describe('withDraftAmount', () => {
  it('sets a line’s proposed amount', () => {
    const next = withDraftAmount(EMPTY_PLAN_DRAFT, LINES[3], money('month', 90_000))
    expect(next.get('food')).toEqual(money('month', 90_000))
  })

  it('takes a line out of the draft when it’s typed back to the plan’s number, in any column', () => {
    const drafted = withDraftAmount(EMPTY_PLAN_DRAFT, LINES[3], money('month', 90_000))
    expect(withDraftAmount(drafted, LINES[3], money('year', 960_000)).has('food')).toBe(false)
  })

  it('never changes the draft it was given', () => {
    withDraftAmount(EMPTY_PLAN_DRAFT, LINES[3], money('month', 90_000))
    expect(EMPTY_PLAN_DRAFT.size).toBe(0)
  })
})

describe('planDraftChanges', () => {
  it('lists real changes in plan order, with the plan’s amount and the draft’s', () => {
    const draft = draftOf([
      ['food', money('month', 90_000)],
      ['pay', money('year', 13_000_000)],
    ])
    expect(planDraftChanges(LINES, draft)).toEqual([
      { lineId: 'pay', plan: money('year', 12_000_000), draft: money('year', 13_000_000) },
      { lineId: 'food', plan: money('month', 80_000), draft: money('month', 90_000) },
    ])
  })

  it('drops an entry the plan has caught up with, and one for a deleted line', () => {
    const draft = draftOf([
      ['rent', money('year', 2_400_000)], // the plan's $2,000 a month
      ['gone', money('month', 5)],
    ])
    expect(planDraftChanges(LINES, draft)).toEqual([])
  })

  it('keeps a unit switch even when the dollars come out the same today', () => {
    const draft = draftOf([['k401', money('year', 1_200_000)]])
    expect(planDraftChanges(LINES, draft).map((c) => c.lineId)).toEqual(['k401'])
  })
})

describe('planDraftChangedIds', () => {
  it('is empty with nothing drafted', () => {
    expect(planDraftChangedIds(LINES, EMPTY_PLAN_DRAFT)).toEqual([])
  })

  it('includes % lines whose dollars follow a drafted income', () => {
    const draft = draftOf([['pay', money('year', 13_000_000)]])
    expect(planDraftChangedIds(LINES, draft)).toEqual(['pay', 'k401'])
  })

  it('includes a unit switch whose dollars match today', () => {
    expect(planDraftChangedIds(LINES, draftOf([['k401', money('year', 1_200_000)]]))).toEqual(['k401'])
  })

  it('leaves out entries equal to the plan', () => {
    expect(planDraftChangedIds(LINES, draftOf([['rent', money('year', 2_400_000)]]))).toEqual([])
  })
})
