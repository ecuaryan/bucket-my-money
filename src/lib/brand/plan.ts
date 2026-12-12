/**
 * Plan tab copy (docs/PLAN.md). One vocabulary: customers see **Plan**; code,
 * tables and RPCs use `plan_*`. No subtitles or helper text (BRAND.md § Voice).
 */

import type { PlanMoneyUnit, PlanSection } from '../planMath'

export const PLAN_TAB_LABEL = 'Plan'
export const PLAN_LOADING_ARIA_LABEL = 'Loading plan'
export const PLAN_LOAD_ERROR_TITLE = 'Couldn’t load your plan'

/** Income the plan hasn't given a job yet. Deliberately not "Unallocated" (vs Unbucketed). */
export const PLAN_UNPLANNED_LABEL = 'Unplanned'
export const PLAN_TAKE_HOME_LABEL = 'Take-home'
export const PLAN_TABLE_ARIA_LABEL = 'Plan'

export const PLAN_EMPTY_BODY = 'Start your plan with your pay.'
export const PLAN_ADD_INCOME_LABEL = 'Add income'

export const PLAN_SECTION_LABELS: Record<PlanSection, string> = {
  income: 'Income',
  withheld: 'Withheld',
  bills: 'Bills',
  buckets: 'Buckets',
}

/** Title of the add sheet for each section. */
export const PLAN_ADD_TITLES: Record<PlanSection, string> = {
  income: 'Add income',
  withheld: 'Add withholding',
  bills: 'Add bill',
  buckets: 'Add bucket',
}

export function planAddLineAriaLabel(section: PlanSection): string {
  return `Add line to ${PLAN_SECTION_LABELS[section]}`
}

/** Column headers. "Every 2 weeks" / "Twice a month", never bi-weekly / bi-monthly. */
export const PLAN_COLUMN_LABELS: Record<PlanMoneyUnit | 'percent', string> = {
  week: 'Weekly',
  two_weeks: 'Every 2 weeks',
  twice_month: 'Twice a month',
  month: 'Monthly',
  year: 'Yearly',
  percent: '%',
}

export const PLAN_VIEW_LABEL = 'View'
export const PLAN_COMPACT_LABEL = 'Compact'
export const PLAN_LARGEST_FIRST_LABEL = 'Largest first'
export const PLAN_COLUMNS_LABEL = 'Columns'
export const PLAN_LOCK_LABEL = 'Lock editing'
export const PLAN_LOCKED_NOTICE = 'Editing is locked. Tap the lock to unlock.'
/** Read-only plan: tapped numbers add up in the pill, "3 selected · $1,850.00" (like History). */
export const PLAN_SUM_SELECTED = 'selected'
export const PLAN_SUM_CLEAR_LABEL = 'Clear total'
export const PLAN_UNDO_LABEL = 'Undo'
export const PLAN_REDO_LABEL = 'Redo'
export const PLAN_EDIT_BAR_LABEL = 'Plan editing'

/** Read out after an undo or redo (the row's glow says the same on screen). */
export function planStepAnnouncement(direction: 'undo' | 'redo', lineName: string): string {
  return `${direction === 'undo' ? 'Undid' : 'Redid'} ${lineName}`
}

// Notes: one household note under the table (docs/PLAN.md § Notes)
export const PLAN_NOTES_TITLE = 'Notes'
export const PLAN_NOTES_ADD_LABEL = 'Add notes'
export const PLAN_NOTES_EDIT_LABEL = 'Edit'

export const PLAN_EDIT_LINE_TITLE = 'Edit line'
export const PLAN_NAME_LABEL = 'Name'
export const PLAN_BUCKET_NAME_LABEL = 'Bucket name'
export const PLAN_NOTE_LABEL = 'Note'
export const PLAN_BUCKET_NOTE_LABEL = 'Bucket note'
export const PLAN_GROSS_AMOUNT_LABEL = 'Gross amount'
export const PLAN_AMOUNT_LABEL = 'Amount'
export const PLAN_PER_LABEL = 'Per'
export const PLAN_BUCKET_LABEL = 'Bucket'
export const PLAN_CHOOSE_BUCKET_OPTION = 'Choose a bucket…'
export const PLAN_NEW_BUCKET_OPTION = 'New bucket'
export const PLAN_NEW_BUCKET_NAME_LABEL = 'New bucket name'
export const PLAN_PAID_BY_LABEL = 'Paid by'
export const PLAN_SAVE_LABEL = 'Save'
export const PLAN_ADD_LABEL = 'Add'
export const PLAN_DELETE_LINE_LABEL = 'Delete line'
export const PLAN_DELETE_CONFIRM = 'Delete'
export const PLAN_MOVE_UP_LABEL = 'Move up'
export const PLAN_MOVE_DOWN_LABEL = 'Move down'

export const PLAN_PAID_BY_NONE = 'None'
export const PLAN_PAID_BY_LABELS = {
  autopay: 'Autopay',
  bill_pay: 'Bill pay',
  by_hand: 'By hand',
} as const
export type PlanPaidBy = keyof typeof PLAN_PAID_BY_LABELS

/** The Per picker reuses the column words. */
export const PLAN_PER_OPTIONS: readonly { unit: PlanMoneyUnit | 'percent'; label: string }[] = [
  { unit: 'week', label: PLAN_COLUMN_LABELS.week },
  { unit: 'two_weeks', label: PLAN_COLUMN_LABELS.two_weeks },
  { unit: 'twice_month', label: PLAN_COLUMN_LABELS.twice_month },
  { unit: 'month', label: PLAN_COLUMN_LABELS.month },
  { unit: 'year', label: PLAN_COLUMN_LABELS.year },
  { unit: 'percent', label: '% of gross' },
]

export function planDeleteLineTitle(name: string): string {
  return `Delete ${name}?`
}
export const PLAN_DELETE_BUCKET_LINE_BODY = 'The bucket and its money stay.'
export const PLAN_DELETE_LINE_BODY = 'It comes off the plan.'
export const PLAN_DELETING_LABEL = 'Deleting…'
export const PLAN_SAVING_LABEL = 'Saving…'

export function planCellAriaLabel(lineName: string, column: string): string {
  return `${lineName}, ${column}`
}
export function planLineDetailsAriaLabel(lineName: string): string {
  return `${lineName}, details`
}
export const PLAN_NOTE_ICON_LABEL = 'Has a note'
/** Read before a Buckets line's balance (under its name), which shows a bucket icon. */
export const PLAN_BUCKET_BALANCE_LABEL = 'In the bucket'

/** Shown where a value can't exist (a % with no income, a deleted bucket's name). */
export const PLAN_EMPTY_VALUE = '—'
/** A % while Hide amounts is on. */
export const PLAN_MASKED_PERCENT = '•••%'
export const PLAN_RELOAD_ERROR = 'Couldn’t refresh your plan.'

export const PLAN_INVALID_AMOUNT = 'Enter an amount like 125 or 125.50.'
export const PLAN_INVALID_PERCENT = 'Enter a percent from 0 to 100.'

// Link to Auto-bucket (docs/PLAN.md § Link to Auto-bucket)
export const PLAN_LINK_TITLE = 'Auto-bucket'
export const PLAN_LINK_BUTTON_ARIA = 'Link to Auto-bucket'
export function planLinkedColumnAria(ruleName: string, column: string): string {
  return `${column}, linked to ${ruleName}`
}
export const PLAN_LINK_SCHEDULE_LABEL = 'Schedule'
export const PLAN_LINK_EACH_RUN_LABEL = 'Each run'
export const PLAN_LINK_BUCKETS_LABEL = 'Buckets'
export const PLAN_LINK_OPEN_LABEL = 'Open in Auto-bucket'
export const PLAN_LINK_RULE_LABEL = 'Rule'
export const PLAN_LINK_NONE_LABEL = 'Not linked'
export const PLAN_LINK_EMPTY =
  'No Auto-bucket rule runs weekly, every 2 weeks, monthly or twice a month.'
export function planLinkConfirmTitle(ruleName: string): string {
  return `Link ${ruleName}?`
}
function bucketCountText(count: number): string {
  return count === 1 ? '1 bucket' : `${count} buckets`
}
/**
 * What linking does to the rule's buckets: a plan with no Buckets lines starts
 * from the rule's (copied in); otherwise the plan's replace them.
 */
export function planLinkConfirmBody(ruleBuckets: number, planBuckets: number): string {
  if (ruleBuckets === 0) return 'Its buckets and amounts will come from your plan.'
  const amounts = ruleBuckets === 1 ? 'its amount' : 'their amounts'
  if (planBuckets === 0) return `Its ${bucketCountText(ruleBuckets)} and ${amounts} will be copied into your plan.`
  return `Its ${bucketCountText(ruleBuckets)} will be replaced by your plan’s ${planBuckets}.`
}
export function planUnlinkConfirmTitle(ruleName: string): string {
  return `Unlink ${ruleName}?`
}
export const PLAN_UNLINK_CONFIRM_BODY = 'It keeps its current buckets and amounts.'
export const PLAN_LINK_ACTION = 'Link'
export const PLAN_UNLINK_ACTION = 'Unlink'
export const PLAN_LINKING_LABEL = 'Saving…'

// Drafts (docs/PLAN.md § Drafts): proposed numbers, applied all at once
export const PLAN_DRAFT_LABEL = 'Draft'
export const PLAN_DRAFT_START_ARIA = 'Start a draft'
function planChangeCount(count: number): string {
  return count === 1 ? '1 change' : `${count} changes`
}
/** The pill while a draft is open: "Draft · 3 changes", never a bare 0. */
export function planDraftPillLabel(count: number): string {
  return `${PLAN_DRAFT_LABEL} · ${count === 0 ? 'No changes' : planChangeCount(count)}`
}
export function planDraftReviewAria(count: number): string {
  return `Review the draft, ${count === 0 ? 'no changes' : planChangeCount(count)}`
}
/** Read out before the plan's number under a number a draft changes. */
export const PLAN_DRAFT_WAS_LABEL = 'was'
/** A cell the draft changes, read out with the plan's number too. */
export function planDraftCellAria(label: string, draftText: string, planText: string): string {
  return `${label}, ${draftText}, ${PLAN_DRAFT_WAS_LABEL} ${planText}`
}
export const PLAN_DRAFT_TITLE = 'Draft'
export const PLAN_DRAFT_NO_CHANGES = 'No changes yet.'
export const PLAN_DRAFT_CURRENT_LABEL = 'Current'
export const PLAN_DRAFT_DRAFT_LABEL = 'Draft'
export const PLAN_DRAFT_CHANGE_LABEL = 'Change'
export const PLAN_DRAFT_APPLY_LABEL = 'Apply changes'
export const PLAN_DRAFT_APPLYING_LABEL = 'Applying…'
export const PLAN_DRAFT_DISCARD_LABEL = 'Discard'
export const PLAN_DRAFT_DISCARDING_LABEL = 'Discarding…'
export const PLAN_DRAFT_DISCARD_TITLE = 'Discard the draft?'
export function planDraftDiscardBody(count: number): string {
  return count === 1 ? 'Its 1 change is lost.' : `Its ${count} changes are lost.`
}
export const PLAN_DRAFT_APPLIED = 'Plan updated'
export const PLAN_DRAFT_STALE = 'The draft changed. Check it and apply again.'
