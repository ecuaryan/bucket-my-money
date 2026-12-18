import { HIDDEN_MONEY_LABEL, MINUS_SIGN, withMinusSign } from '@/lib/formatMoney'
import { PLAN_EMPTY_VALUE, PLAN_MASKED_PERCENT } from '@/lib/brand'
import {
  cellCents,
  cellPercentBp,
  centsToInput,
  bpToInput,
  lineYearlyUnits,
  parseCents,
  parsePercentBp,
  type PlanSection,
} from '@/lib/planMath'
import type { PlanColumn, PlanLine } from '@/lib/plan'

const withCents = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * Cents for a table cell: always two decimals so a column lines up ($0.00 next
 * to $91.92). Masked like every other amount while Hide amounts is on.
 */
export function formatCellCents(cents: bigint, masked: boolean): string {
  if (masked) return HIDDEN_MONEY_LABEL
  // Exact: cents fits a double well within 2^53, and /100 is display only.
  return withMinusSign(withCents.format(Number(cents) / 100))
}

/** A change in cents with its sign: +$100.00, −$50.00, $0.00. Masked like every amount. */
export function formatSignedCellCents(cents: bigint, masked: boolean): string {
  if (masked || cents === 0n) return formatCellCents(cents, masked)
  return `${cents > 0n ? '+' : MINUS_SIGN}${formatCellCents(cents > 0n ? cents : -cents, false)}`
}

export function formatPercentBp(bp: bigint | null, masked: boolean): string {
  if (bp === null) return PLAN_EMPTY_VALUE
  if (masked) return PLAN_MASKED_PERCENT
  const sign = bp < 0n ? MINUS_SIGN : ''
  const abs = bp < 0n ? -bp : bp
  return `${sign}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}%`
}

/** The text shown in one cell for a yearly amount. */
export function cellText(
  yearlyUnits: bigint,
  column: PlanColumn,
  grossCents: bigint,
  masked: boolean,
): string {
  if (column === 'percent') return formatPercentBp(cellPercentBp(yearlyUnits, grossCents), masked)
  return formatCellCents(cellCents(yearlyUnits, column), masked)
}

/**
 * The plan's text for a cell a draft changes, or null when the draft leaves
 * that cell's number alone. Compared by value, so it holds while masked.
 */
export function cellWasText(
  draftYearly: bigint,
  draftGross: bigint,
  planYearly: bigint,
  planGross: bigint,
  column: PlanColumn,
  masked: boolean,
): string | null {
  const same =
    column === 'percent'
      ? cellPercentBp(draftYearly, draftGross) === cellPercentBp(planYearly, planGross)
      : cellCents(draftYearly, column) === cellCents(planYearly, column)
  return same ? null : cellText(planYearly, column, planGross, masked)
}

/** The plain text an input starts with when a cell becomes editable. */
export function cellInputText(line: PlanLine, column: PlanColumn, grossCents: bigint): string {
  if (line.unit === column) {
    return column === 'percent' ? bpToInput(line.percentBp ?? 0n) : centsToInput(line.amountCents ?? 0n)
  }
  const yearly = lineYearlyUnits(line, grossCents)
  if (column === 'percent') return bpToInput(cellPercentBp(yearly, grossCents) ?? 0n)
  return centsToInput(cellCents(yearly, column))
}

/** Parse what was typed into a column: cents, or basis points for %. */
export function parseCellInput(column: PlanColumn, text: string): bigint | null {
  return column === 'percent' ? parsePercentBp(text) : parseCents(text)
}

/** Income can't be a percentage, so its % cell is never editable. */
export function canEditColumn(section: PlanSection, column: PlanColumn): boolean {
  return !(section === 'income' && column === 'percent')
}

export interface PlanCellEdit {
  lineId: string
  column: PlanColumn
  text: string
  /** What the cell showed when it opened: leaving it unchanged stores nothing. */
  initial: string
  /** Set after Enter on text that isn't a valid amount; the cell stays open. */
  invalid: boolean
  /** Opened in a draft: its number goes to a draft even if that one has since ended. */
  inDraft: boolean
}

/** Stable id of a cell's button, so focus can return to it after an edit. */
export function planCellButtonId(lineId: string, column: PlanColumn): string {
  return `plan-cell-${lineId}-${column}`
}

/**
 * Largest first: each line by its yearly amount, biggest first. Ties keep the
 * saved order, across sections (the table keeps Income apart).
 */
export function largestFirst(lines: readonly PlanLine[], grossCents: bigint): PlanLine[] {
  const yearly = new Map(lines.map((l) => [l.id, lineYearlyUnits(l, grossCents)]))
  return [...lines].sort((a, b) => {
    const d = yearly.get(b.id)! - yearly.get(a.id)!
    return d > 0n ? 1 : d < 0n ? -1 : 0
  })
}

/** Lines in an order held from before (new lines after, in the order given). */
export function inHeldOrder(lines: readonly PlanLine[], heldIds: readonly string[]): PlanLine[] {
  const at = new Map(heldIds.map((id, i) => [id, i]))
  const rank = (l: PlanLine) => at.get(l.id) ?? heldIds.length
  return [...lines].sort((a, b) => rank(a) - rank(b))
}

/** A tapped cell in a read-only plan's running total (locked, or a shared member). */
export function planSumKey(lineId: string, column: PlanColumn): string {
  return `${lineId}:${column}`
}

/**
 * The running total of the tapped money cells still on screen: a line that's
 * gone or a column that's hidden drops out, so the total never counts a cell
 * you can't see (or untap). Read from the lines each time, so it follows a
 * number that changes on another phone.
 */
export function planSumTotal(
  lines: readonly PlanLine[],
  keys: ReadonlySet<string>,
  columns: readonly PlanColumn[],
  grossCents: bigint,
): { count: number; cents: bigint } {
  let count = 0
  let cents = 0n
  if (keys.size === 0) return { count, cents }
  for (const line of lines) {
    const yearly = lineYearlyUnits(line, grossCents)
    for (const column of columns) {
      if (column === 'percent' || !keys.has(planSumKey(line.id, column))) continue
      count += 1
      cents += cellCents(yearly, column)
    }
  }
  return { count, cents }
}
