/**
 * Plan drafts (docs/PLAN.md § Drafts): proposed numbers laid over the plan.
 * Pure: no React, no Supabase. A draft maps a line id to the amount proposed
 * for it; every view of the plan (table, totals, Largest first, Add up) runs
 * unchanged on the lines with those amounts swapped in.
 */

import {
  PERIODS_PER_YEAR,
  lineYearlyUnits,
  planTotals,
  type PlanAmount,
  type PlanAmountLine,
} from '@/lib/planMath'

/** A household's open draft: each changed line's proposed amount, by line id. */
export type PlanDraft = ReadonlyMap<string, PlanAmount>

export const EMPTY_PLAN_DRAFT: PlanDraft = new Map()

/** The stored amount of a line (or a draft entry), without anything else. */
export function amountOf(line: PlanAmount): PlanAmount {
  return { unit: line.unit, amountCents: line.amountCents, percentBp: line.percentBp }
}

/**
 * Whether two amounts are the same number on the plan: the same percent, or
 * money that comes to the same yearly amount ($100 a month is $1,200 a year).
 * Mirrors SQL `_plan_same_amount` (migration 133).
 */
export function samePlanAmount(a: PlanAmount, b: PlanAmount): boolean {
  if (a.unit === 'percent' || b.unit === 'percent') {
    return a.unit === b.unit && (a.percentBp ?? null) === (b.percentBp ?? null)
  }
  return (a.amountCents ?? 0n) * PERIODS_PER_YEAR[a.unit] === (b.amountCents ?? 0n) * PERIODS_PER_YEAR[b.unit]
}

/** The lines with the draft's amounts swapped in (lines the draft doesn't touch are the same objects). */
export function planLinesWithDraft<T extends PlanAmountLine & { id: string }>(
  lines: readonly T[],
  draft: PlanDraft,
): T[] {
  if (draft.size === 0) return [...lines]
  return lines.map((line) => {
    const proposed = draft.get(line.id)
    return proposed ? { ...line, ...amountOf(proposed) } : line
  })
}

/**
 * The draft with one line's proposed amount set. An amount equal to the
 * plan's takes the line out of the draft (as `set_plan_draft_amount` does).
 */
export function withDraftAmount(draft: PlanDraft, planLine: PlanAmount & { id: string }, amount: PlanAmount): PlanDraft {
  const next = new Map(draft)
  if (samePlanAmount(planLine, amount)) next.delete(planLine.id)
  else next.set(planLine.id, amountOf(amount))
  return next
}

/** One line the draft changes: its amount on the plan now, and in the draft. */
export interface PlanDraftChange {
  lineId: string
  plan: PlanAmount
  draft: PlanAmount
}

/**
 * The draft's real changes, in plan order: entries for lines still on the
 * plan whose amount differs from the plan's. An entry the plan has since
 * caught up with isn't a change. This is exactly what applying writes.
 */
export function planDraftChanges<T extends PlanAmountLine & { id: string }>(
  lines: readonly T[],
  draft: PlanDraft,
): PlanDraftChange[] {
  const changes: PlanDraftChange[] = []
  for (const line of lines) {
    const proposed = draft.get(line.id)
    if (proposed && !samePlanAmount(line, proposed)) {
      changes.push({ lineId: line.id, plan: amountOf(line), draft: amountOf(proposed) })
    }
  }
  return changes
}

/**
 * Every line whose number the draft changes, in plan order: the draft's own
 * changes, and % lines whose dollars follow a drafted income. This is what
 * the table marks, the review sheet lists and the pill counts.
 */
export function planDraftChangedIds<T extends PlanAmountLine & { id: string }>(
  lines: readonly T[],
  draft: PlanDraft,
): string[] {
  if (draft.size === 0) return []
  const drafted = planLinesWithDraft(lines, draft)
  const planGross = planTotals(lines).grossCents
  const draftGross = planTotals(drafted).grossCents
  const changed = new Set(planDraftChanges(lines, draft).map((c) => c.lineId))
  return lines
    .filter(
      (line, i) =>
        changed.has(line.id) || lineYearlyUnits(line, planGross) !== lineYearlyUnits(drafted[i], draftGross),
    )
    .map((line) => line.id)
}
