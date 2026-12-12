/**
 * Plan data layer (docs/PLAN.md). Reads go through RLS (adults of the family);
 * every write is an admin-only RPC. Amounts cross into the app as BigInt at
 * this boundary and never become floats again until they are formatted.
 */

import { supabase } from '@/lib/supabase'
import { formatErrorMessage } from '@/lib/errorMessage'
import type { PlanPaidBy } from '@/lib/brand'
import type { PlanDraft, PlanDraftChange } from '@/lib/planDraft'
import {
  PLAN_MONEY_UNITS,
  type PlanAmount,
  type PlanAmountLine,
  type PlanMoneyUnit,
  type PlanSection,
  type PlanUnit,
} from '@/lib/planMath'

export const PLAN_SECTIONS: readonly PlanSection[] = ['income', 'withheld', 'bills', 'buckets']

export interface PlanLine extends PlanAmountLine {
  id: string
  /** Null on bucket lines: they show their bucket's name. */
  name: string | null
  bucketId: string | null
  paidBy: PlanPaidBy | null
  /** Null on bucket lines: they show their bucket's notes. */
  notes: string | null
  sortOrder: number
}

type PlanLineRow = {
  id: string
  section: string
  name: string | null
  unit: string
  amount_cents: number | null
  percent_bp: number | null
  bucket_id: string | null
  paid_by: string | null
  notes: string | null
  sort_order: number
}

const SECTION_ORDER: Record<PlanSection, number> = { income: 0, withheld: 1, bills: 2, buckets: 3 }

export function planLineFromRow(row: PlanLineRow): PlanLine {
  return {
    id: row.id,
    section: row.section as PlanSection,
    name: row.name,
    unit: row.unit as PlanUnit,
    amountCents: row.amount_cents === null ? null : BigInt(row.amount_cents),
    percentBp: row.percent_bp === null ? null : BigInt(row.percent_bp),
    bucketId: row.bucket_id,
    paidBy: row.paid_by as PlanPaidBy | null,
    notes: row.notes,
    sortOrder: row.sort_order,
  }
}

const PLAN_LINE_CONTENT_FIELDS = [
  'section', 'name', 'unit', 'amount_cents', 'percent_bp', 'bucket_id', 'paid_by', 'notes',
] as const

/**
 * Whether a realtime update only moved a line (sort order), with nothing the
 * table shows changed. Reorders don't glow: the rows moving is the signal.
 */
export function planLineOnlyMoved(oldRow: Record<string, unknown>, newRow: Record<string, unknown>): boolean {
  if (!('sort_order' in oldRow)) return false // no old row to compare
  return PLAN_LINE_CONTENT_FIELDS.every((field) => oldRow[field] === newRow[field])
}

/** Lines in display order: section, then the household's own order. */
export function sortPlanLines(lines: readonly PlanLine[]): PlanLine[] {
  return [...lines].sort(
    (a, b) =>
      SECTION_ORDER[a.section] - SECTION_ORDER[b.section] || a.sortOrder - b.sortOrder,
  )
}

const PLAN_LINE_COLUMNS = 'id, section, name, unit, amount_cents, percent_bp, bucket_id, paid_by, notes, sort_order'

/** Whether the household has a plan with any line (a shared member's tab shows only then). */
export async function fetchPlanHasLines(): Promise<boolean> {
  const { count, error } = await supabase
    .from('plan_lines')
    .select('id', { count: 'exact', head: true })
  if (error) throw new Error(formatErrorMessage(error))
  return (count ?? 0) > 0
}

/** Amount args for an RPC: cents for money units, basis points for percent. */
function amountArgs(unit: PlanUnit, value: bigint) {
  return unit === 'percent'
    ? { p_unit: unit, p_percent_bp: Number(value) }
    : { p_unit: unit, p_amount_cents: Number(value) }
}

async function rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await supabase.rpc(fn as never, args as never)
  if (error) throw new Error(formatErrorMessage(error))
  return data
}

export interface NewPlanLine {
  section: PlanSection
  unit: PlanUnit
  /** Cents, or basis points when unit is `percent`. */
  value: bigint
  name?: string | null
  bucketId?: string | null
  paidBy?: PlanPaidBy | null
  notes?: string | null
}

export async function addPlanLine(line: NewPlanLine): Promise<string> {
  const id = await rpc('add_plan_line', {
    p_section: line.section,
    ...amountArgs(line.unit, line.value),
    p_name: line.name ?? null,
    p_bucket_id: line.bucketId ?? null,
    p_paid_by: line.paidBy ?? null,
    p_notes: line.notes ?? null,
  })
  return id as string
}

/** A draft opened (maybe on the other phone): the plan's numbers change only through it. */
export class PlanDraftOpenError extends Error {}

export async function setPlanLineAmount(lineId: string, unit: PlanUnit, value: bigint): Promise<void> {
  const { error } = await supabase.rpc('set_plan_line_amount' as never, { p_line_id: lineId, ...amountArgs(unit, value) } as never)
  if (error?.code === '55000') throw new PlanDraftOpenError(error.message)
  if (error) throw new Error(formatErrorMessage(error))
}

export async function updatePlanLineDetails(
  lineId: string,
  details: { name: string | null; paidBy: PlanPaidBy | null; notes: string | null },
): Promise<void> {
  await rpc('update_plan_line_details', {
    p_line_id: lineId,
    p_name: details.name,
    p_paid_by: details.paidBy,
    p_notes: details.notes,
  })
}

export async function deletePlanLine(lineId: string): Promise<void> {
  await rpc('delete_plan_line', { p_line_id: lineId })
}

export async function reorderPlanLines(section: PlanSection, lineIds: string[]): Promise<void> {
  await rpc('reorder_plan_lines', { p_section: section, p_line_ids: lineIds })
}

/** The section's line ids, in order, with one line moved up or down; null at an end. */
export function movedSectionIds(
  lines: readonly PlanLine[],
  lineId: string,
  direction: 'up' | 'down',
): string[] | null {
  const line = lines.find((l) => l.id === lineId)
  if (!line) return null
  const ids = sortPlanLines(lines.filter((l) => l.section === line.section)).map((l) => l.id)
  const from = ids.indexOf(lineId)
  const to = direction === 'up' ? from - 1 : from + 1
  if (to < 0 || to >= ids.length) return null
  ids.splice(from, 1)
  ids.splice(to, 0, lineId)
  return ids
}

/** Lines with one section put in the given order (an optimistic reorder). */
export function withSectionOrder(
  lines: readonly PlanLine[],
  section: PlanSection,
  lineIds: readonly string[],
): PlanLine[] {
  const order = new Map(lineIds.map((id, index) => [id, index]))
  return sortPlanLines(
    lines.map((l) => (l.section === section && order.has(l.id) ? { ...l, sortOrder: order.get(l.id)! } : l)),
  )
}

// ---------------------------------------------------------------------------
// Drafts (migration 133, docs/PLAN.md § Drafts). Adults (admin or shared)
// start, edit, apply and discard the household's one draft.
// ---------------------------------------------------------------------------

type PlanDraftRow = { line_id: string; unit: string; amount_cents: number | null; percent_bp: number | null }

export interface PlanWithDraft {
  lines: PlanLine[]
  /** The household's open draft, or null when there is none (or no plan yet). */
  draft: PlanDraft | null
  /** When the open draft started: which draft this is. */
  draftStartedAt: string | null
}

/**
 * The plan's lines and its draft, in one read, so they always agree: an apply
 * on the other phone never shows here as the old plan with no draft.
 */
export async function fetchPlanWithDraft(): Promise<PlanWithDraft> {
  const { data, error } = await supabase
    .from('plans')
    .select(`draft_started_at, plan_lines(${PLAN_LINE_COLUMNS}), plan_draft_lines(line_id, unit, amount_cents, percent_bp)`)
    .maybeSingle()
  if (error) throw new Error(formatErrorMessage(error, 'Couldn’t load your plan.'))
  const lines = sortPlanLines(((data?.plan_lines ?? []) as PlanLineRow[]).map(planLineFromRow))
  const draftStartedAt = data?.draft_started_at ?? null
  if (!draftStartedAt) return { lines, draft: null, draftStartedAt: null }
  const rows = (data?.plan_draft_lines ?? []) as PlanDraftRow[]
  const draft: PlanDraft = new Map(
    rows.map((row) => [
      row.line_id,
      {
        unit: row.unit as PlanUnit,
        amountCents: row.amount_cents === null ? null : BigInt(row.amount_cents),
        percentBp: row.percent_bp === null ? null : BigInt(row.percent_bp),
      },
    ]),
  )
  return { lines, draft, draftStartedAt }
}

export async function startPlanDraft(): Promise<void> {
  await rpc('start_plan_draft', {})
}

/** A number typed in the draft; one equal to the plan's takes the line out of it. */
export async function setPlanDraftAmount(lineId: string, unit: PlanUnit, value: bigint): Promise<void> {
  await rpc('set_plan_draft_amount', { p_line_id: lineId, ...amountArgs(unit, value) })
}

export async function discardPlanDraft(): Promise<void> {
  await rpc('discard_plan_draft', {})
}

/** The draft moved since the review sheet showed it: nothing was applied. */
export class PlanDraftChangedError extends Error {}

function amountJson(prefix: 'plan' | 'draft', amount: PlanAmount) {
  return {
    [`${prefix}_unit`]: amount.unit,
    [`${prefix}_amount_cents`]: amount.amountCents === null ? null : Number(amount.amountCents),
    [`${prefix}_percent_bp`]: amount.percentBp === null ? null : Number(amount.percentBp),
  }
}

/**
 * Write the changes the review sheet showed to the plan, all at once, and end
 * the draft. Throws PlanDraftChangedError (writing nothing) if they aren't the
 * draft's changes any more.
 */
export async function applyPlanDraft(changes: readonly PlanDraftChange[]): Promise<void> {
  const p_changes = changes.map((c) => ({ line_id: c.lineId, ...amountJson('plan', c.plan), ...amountJson('draft', c.draft) }))
  const { error } = await supabase.rpc('apply_plan_draft', { p_changes })
  if (error?.code === '55000') throw new PlanDraftChangedError(error.message)
  if (error) throw new Error(formatErrorMessage(error))
}

// ---------------------------------------------------------------------------
// View preferences: per person, per device (like Hide amounts). They never
// change the plan, so they live in localStorage, not the database.
// ---------------------------------------------------------------------------

export type PlanColumn = PlanMoneyUnit | 'percent'
export const PLAN_COLUMNS: readonly PlanColumn[] = [...PLAN_MONEY_UNITS, 'percent']

export interface PlanViewPrefs {
  hiddenColumns: PlanColumn[]
  compact: boolean
  /** Each section's lines biggest first, instead of the saved order (view only). */
  largestFirst: boolean
  /** A safety lock (admins; shared members in a draft): taps add up instead of editing. */
  locked: boolean
  /** The draft review sheet's period; null opens it on the ⚡ linked column, else Monthly. */
  draftPeriod: PlanMoneyUnit | null
}

export const DEFAULT_PLAN_VIEW: PlanViewPrefs = {
  hiddenColumns: [],
  compact: false,
  largestFirst: false,
  locked: false,
  draftPeriod: null,
}

const PLAN_VIEW_STORAGE_PREFIX = 'bucketmymoney_plan_view:'

export function planViewStorageKey(memberId: string): string {
  return `${PLAN_VIEW_STORAGE_PREFIX}${memberId}`
}

export function readPlanView(memberId: string): PlanViewPrefs {
  try {
    const raw = localStorage.getItem(planViewStorageKey(memberId))
    if (!raw) return DEFAULT_PLAN_VIEW
    const parsed = JSON.parse(raw) as Partial<PlanViewPrefs>
    const hidden = (parsed.hiddenColumns ?? []).filter((c): c is PlanColumn =>
      (PLAN_COLUMNS as readonly string[]).includes(c),
    )
    // At least one column always stays visible.
    return {
      hiddenColumns: hidden.length >= PLAN_COLUMNS.length ? [] : hidden,
      compact: parsed.compact === true,
      largestFirst: parsed.largestFirst === true,
      locked: parsed.locked === true,
      draftPeriod: (PLAN_MONEY_UNITS as readonly unknown[]).includes(parsed.draftPeriod)
        ? (parsed.draftPeriod as PlanMoneyUnit)
        : null,
    }
  } catch {
    return DEFAULT_PLAN_VIEW
  }
}

export function writePlanView(memberId: string, prefs: PlanViewPrefs): void {
  try {
    localStorage.setItem(planViewStorageKey(memberId), JSON.stringify(prefs))
  } catch {
    // private mode: the view simply isn't remembered
  }
}

// ---------------------------------------------------------------------------
// Link to Auto-bucket (migration 116). The plan sets one household rule's
// lines; the database keeps them in sync and refuses any other writer.
// ---------------------------------------------------------------------------

export type PlanLinkColumn = Exclude<PlanMoneyUnit, 'year'>

/** The rule cadence fields that decide whether (and where) it can link. */
export interface PlanRuleCadence {
  auto_organize_type: string
  interval_count: number | null
  interval_unit: string | null
  days_of_month: number[] | null
}

/**
 * The Plan column a rule's schedule matches, or null when it has none
 * (mirrors SQL `plan_rule_runs_per_year`): every week, every 2 weeks, once a
 * month, twice a month.
 */
export function planColumnForRule(rule: PlanRuleCadence): PlanLinkColumn | null {
  if (rule.auto_organize_type === 'interval' && rule.interval_unit === 'week') {
    if (rule.interval_count === 1) return 'week'
    if (rule.interval_count === 2) return 'two_weeks'
  }
  if (rule.auto_organize_type === 'monthly' && rule.days_of_month) {
    // Days must run every month as counted: 1..28, or 0 (last day). 0 and 28
    // land on the same date in February, so they don't make twice a month.
    const days = rule.days_of_month
    if (!days.every((d) => d >= 0 && d <= 28)) return null
    if (days.length === 1) return 'month'
    if (days.length === 2 && days[0] !== days[1] && !(days.includes(0) && days.includes(28))) return 'twice_month'
  }
  return null
}

/** Whether a rule can be linked: a household Auto-bucket (not top-up/save-off) on a Plan schedule. */
export function isPlanLinkableRule(
  rule: PlanRuleCadence & { auto_organize_kind: string; owner_member_id: string | null },
): boolean {
  return rule.auto_organize_kind === 'organize' && rule.owner_member_id === null && planColumnForRule(rule) !== null
}

/** The household's linked rule id, or null (also null for children, who can't read plans). */
export async function fetchPlanRuleId(): Promise<string | null> {
  const { data, error } = await supabase.from('plans').select('auto_organize_id').maybeSingle()
  if (error) throw new Error(formatErrorMessage(error))
  return data?.auto_organize_id ?? null
}

/** The household's plan notes, or null (also null for children, who can't read plans). */
export async function fetchPlanNotes(): Promise<string | null> {
  const { data, error } = await supabase.from('plans').select('notes').maybeSingle()
  if (error) throw new Error(formatErrorMessage(error))
  return data?.notes ?? null
}

/** Longest plan note (plans_notes_length in migration 119). */
export const PLAN_NOTES_MAX_LENGTH = 20_000

/** Replace the plan notes (admins); blank clears them. */
export async function setPlanNotes(notes: string | null): Promise<void> {
  await rpc('set_plan_notes', { p_notes: notes })
}

/** Link one rule (its lines then come from the plan), or unlink with null. */
export async function linkPlanRule(ruleId: string | null): Promise<void> {
  await rpc('link_plan_rule', { p_auto_organize_id: ruleId })
}
