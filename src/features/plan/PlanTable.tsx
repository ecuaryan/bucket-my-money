import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { blockShiftY } from '@/features/buckets/rowLongPressReorder'
import { useRowLongPressReorder } from '@/features/buckets/useRowLongPressReorder'
import { GripDots } from '@/components/ui/DragHandle'
import { BucketIcon } from '@/components/ui/SegmentedTabIcons'
import { formatMoney } from '@/lib/formatMoney'
import { prefersReducedMotion } from '@/lib/motion'
import {
  PLAN_BUCKET_BALANCE_LABEL,
  PLAN_COLUMN_LABELS,
  PLAN_LINK_BUTTON_ARIA,
  PLAN_NOTE_ICON_LABEL,
  PLAN_PAID_BY_LABELS,
  PLAN_SECTION_LABELS,
  PLAN_TABLE_ARIA_LABEL,
  PLAN_TAKE_HOME_LABEL,
  PLAN_UNPLANNED_LABEL,
  PLAN_VIEW_LABEL,
  planAddLineAriaLabel,
  planCellAriaLabel,
  planDraftCellAria,
  PLAN_DRAFT_WAS_LABEL,
  planLineDetailsAriaLabel,
  planLinkedColumnAria,
} from '@/lib/brand'
import { cellCents, lineYearlyUnits, type PlanSection, type PlanTotals } from '@/lib/planMath'
import { PLAN_SECTIONS, type PlanColumn, type PlanLine } from '@/lib/plan'
import {
  canEditColumn,
  cellText,
  cellWasText,
  formatCellCents,
  planCellButtonId,
  planSumKey,
  type PlanCellEdit,
} from './planCells'
import { planDraftClasses } from './planDraftClasses'

/**
 * Compact pads cells thinly, so each row ends with an 8px spacer (a flex
 * pseudo-element in the row's own color): the last column never sits on the
 * table's edge.
 */
function rowEnd(compact: boolean): string {
  return compact ? " after:w-2 after:shrink-0 after:content-['']" : ''
}

/** Sum of each bucket line's floored amount in one column: what a linked rule moves per run. */
function sumPerRun(lines: readonly PlanLine[], gross: bigint, column: PlanColumn): bigint {
  if (column === 'percent') return 0n
  let total = 0n
  for (const line of lines) {
    if (line.section !== 'buckets' || !line.bucketId) continue
    total += cellCents(lineYearlyUnits(line, gross), column)
  }
  return total
}

/** While a draft is open: the plan as it is, so each number the draft changes shows the plan's under it. */
export interface PlanDraftBasis {
  lines: readonly PlanLine[]
  linesById: ReadonlyMap<string, PlanLine>
  totals: PlanTotals
}

interface Props {
  /** The lines as shown: the draft's numbers while one is open. */
  lines: readonly PlanLine[]
  totals: PlanTotals
  columns: readonly PlanColumn[]
  compact: boolean
  /** The plan's structure can change here: add, reorder and open lines to edit (admins, unlocked). */
  canEdit: boolean
  /** Numbers can be typed (admins; any adult while a draft is open), unless locked. */
  canEditAmounts: boolean
  draftBasis: PlanDraftBasis | null
  /** Lines glowing now; a new count restarts a line's glow. */
  flashIds: ReadonlyMap<string, number>
  editing: PlanCellEdit | null
  /** Display name and notes per line (bucket lines use their bucket's). */
  lineName: (line: PlanLine) => string
  lineHasNote: (line: PlanLine) => boolean
  /** What's in a Buckets line's bucket now (dollars), shown under its name; null for other lines. */
  bucketBalance: (line: PlanLine) => number | null
  /** Whether the line's sheet has anything to show (admins always; viewers need a note or Paid by). */
  lineHasDetails: (line: PlanLine) => boolean
  /** True while Hide amounts masks numbers (applies to % too). */
  masked: boolean
  onStartEdit: (line: PlanLine, column: PlanColumn) => void
  onEditText: (text: string) => void
  onCommit: (via: 'enter' | 'blur') => void
  onCancel: () => void
  onOpenLine: (line: PlanLine) => void
  /**
   * Largest first (View): Income keeps its section, and every line going out
   * shows in one list with no section headers. Nothing can be dragged.
   */
  sorted: boolean
  /** A finished drag: the section's line ids in their new order. */
  onReorder: (section: PlanSection, lineIds: string[]) => void
  onAdd: (section: PlanSection) => void
  onOpenView: () => void
  /** The lock is on: a tap on a number that would otherwise be typed into says why nothing opens. */
  locked: boolean
  /** The lock is on for someone who could otherwise edit lines (an admin): tapping a name says so too. */
  linesLocked: boolean
  /** A tap on something that would be editable if editing weren't locked (the hint anchors to it). */
  onLockedTap: (target: HTMLElement) => void
  /**
   * Read-only (locked, or a shared member): tapping a money cell adds it to a
   * running total, tapping it again takes it out. Null while editing.
   */
  onToggleSum: ((lineId: string, column: PlanColumn) => void) | null
  /** The cells in the running total (`planSumKey`). */
  summed: ReadonlySet<string>
  /** The column the linked Auto-bucket rule runs on (⚡), if linked. */
  linkedColumn: PlanColumn | null
  linkedRuleName: string | null
  onOpenLink: () => void
}

/** Largest first keeps only Income's section; every other line joins one list. */
const SORTED_SECTIONS: readonly PlanSection[] = ['income']

/**
 * The plan as a spreadsheet-like table: line names pinned left, the header and
 * Unplanned pinned on top, numbers scrolling both ways. Reads like a paycheck:
 * Income → Withheld → Take-home → Bills → Buckets (docs/PLAN.md § The table).
 */
export default function PlanTable(props: Props) {
  const { lines, totals, columns, compact, canEdit, masked, sorted } = props
  const gross = totals.grossCents
  // The sections with headers; while sorted, the rest show as one list below.
  const sections = sorted ? SORTED_SECTIONS : PLAN_SECTIONS
  const outLines = sorted ? lines.filter((line) => line.section !== 'income') : []

  // Compact fits the names plus three full money columns on a 390px phone.
  // Yearly is wider in both views so six-figure totals fit.
  const nameW = compact ? 'w-[124px]' : 'w-[150px]'
  const cellW = (column: PlanColumn) =>
    compact
      ? `${column === 'year' ? 'w-[92px]' : 'w-[77px]'} text-[11px]`
      : `${column === 'year' ? 'w-[120px]' : 'w-[108px]'} text-[13px]`
  const pad = compact ? 'px-1' : 'px-3'
  const nameCell = `sticky left-0 z-10 ${nameW} shrink-0 border-r border-zinc-800`
  const numCell = (column: PlanColumn) => `${cellW(column)} shrink-0 ${pad} text-right tabular-nums whitespace-nowrap`
  // Line cells hold a full-width button or input, so they pad less.
  const lineCell = (column: PlanColumn) =>
    `${cellW(column)} shrink-0 ${compact ? 'px-0.5' : 'px-1'} text-right tabular-nums whitespace-nowrap`

  // The page scrolls vertically; the table scrolls only sideways. The header
  // (column names + Unplanned) pins under the app bar, and the section being
  // read pins under it until the next section's header pushes it out.
  const headRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  // The body's sideways scroll box can't pin to the page, so each section's
  // header has a copy over the body, natively sticky inside a box that runs
  // from its header to the next one's (the last: to the section's end). The
  // browser pins and pushes it with the scroll itself; script only places the
  // boxes when the layout changes, never while scrolling.
  const wrapRef = useRef<HTMLDivElement>(null)
  const groupRefs = useRef(new Map<PlanSection, HTMLDivElement>())
  const copyBoxes = useRef(new Map<PlanSection, HTMLDivElement>())
  const copies = useRef(new Map<PlanSection, HTMLDivElement>())

  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const head = headRef.current
    if (!wrap || !head) return
    // Before paint, and again in the same frame as any change in size.
    const place = () => {
      const top = wrap.getBoundingClientRect().top
      const headers = sections.map((section) => groupRefs.current.get(section)?.firstElementChild?.getBoundingClientRect())
      sections.forEach((section, i) => {
        const box = copyBoxes.current.get(section)
        const header = headers[i]
        const group = groupRefs.current.get(section)
        if (!box || !header || !group) return
        const end = headers[i + 1]?.top ?? group.getBoundingClientRect().bottom
        box.style.top = `${header.top - top}px`
        box.style.height = `${end - header.top}px`
      })
      wrap.style.setProperty('--plan-head-h', `${head.getBoundingClientRect().height}px`)
      settle()
    }
    // A copy that isn't pinned sits exactly over its real header: touches go
    // through to the real one. (Only where taps land, never what's drawn.)
    let frame = 0
    const settle = () => {
      frame = 0
      sections.forEach((section) => {
        const copy = copies.current.get(section)
        const header = groupRefs.current.get(section)?.firstElementChild
        if (!copy || !header) return
        const pinned = Math.abs(copy.getBoundingClientRect().top - header.getBoundingClientRect().top) > 0.5
        copy.style.pointerEvents = pinned ? 'auto' : 'none'
      })
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(settle)
    }
    place()
    const resized = new ResizeObserver(place)
    resized.observe(head)
    groupRefs.current.forEach((group) => resized.observe(group))
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      resized.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
    }
  }, [sections])

  // Every sideways scroller (body, header, copies) keeps in step with the one
  // being scrolled.
  useEffect(() => {
    const head = headRef.current
    const body = bodyRef.current
    if (!head || !body) return
    const scrollers = [body, head, ...copies.current.values()]
    // Copies just shown (Largest first turned off) start where the body is.
    for (const copy of copies.current.values()) copy.scrollLeft = body.scrollLeft
    // A value we set on one fires its scroll event a frame later; skip that
    // echo so it never drags the others back mid-fling.
    const echo = new WeakMap<HTMLElement, number>()
    // Sub-pixel tolerance: high-DPI screens can round scrollLeft when it's set.
    const same = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1
    const follow = (from: HTMLElement) => () => {
      if (same(echo.get(from), from.scrollLeft)) {
        echo.delete(from)
        return
      }
      for (const to of scrollers) {
        if (to !== from && !same(to.scrollLeft, from.scrollLeft)) {
          echo.set(to, from.scrollLeft)
          to.scrollLeft = from.scrollLeft
        }
      }
    }
    const listeners = scrollers.map((el) => [el, follow(el)] as const)
    for (const [el, on] of listeners) el.addEventListener('scroll', on, { passive: true })
    return () => {
      for (const [el, on] of listeners) el.removeEventListener('scroll', on)
    }
  }, [sections])

  /** Where the pinned headers end: the table's, or the section copy pinned under it. */
  const pinnedBottom = () => {
    let bottom = headRef.current?.getBoundingClientRect().bottom ?? 0
    copies.current.forEach((copy) => {
      const box = copy.getBoundingClientRect()
      if (box.top <= bottom + 0.5) bottom = Math.max(bottom, box.bottom)
    })
    return bottom
  }

  // Keyboard focus in a real section header shows it, not the copy over it.
  const copyOver = (target: EventTarget) =>
    PLAN_SECTIONS.map((section) =>
      groupRefs.current.get(section)?.firstElementChild?.contains(target as Node) ? copies.current.get(section) : undefined,
    ).find(Boolean)

  const basis = props.draftBasis
  const sectionHeader = (section: PlanSection, pinnedCopy: boolean) => (
    <SectionHeader
      section={section}
      subtotal={totals.sections[section]}
      {...{ columns, gross, masked, canEdit, compact, nameCell, numCell }}
      keepActionRoom={props.linesLocked}
      basis={
        basis
          ? {
              subtotal: basis.totals.sections[section],
              gross: basis.totals.grossCents,
              linkedRunCents:
                section === 'buckets' && props.linkedColumn
                  ? sumPerRun(basis.lines, basis.totals.grossCents, props.linkedColumn)
                  : null,
            }
          : null
      }
      onAdd={props.onAdd}
      linkedColumn={props.linkedColumn}
      linkedRunCents={
        section === 'buckets' && props.linkedColumn ? sumPerRun(lines, gross, props.linkedColumn) : null
      }
      onOpenLink={props.onOpenLink}
      pinnedCopy={pinnedCopy}
    />
  )

  const unplanned = totals.unplannedUnits
  const unplannedTone =
    unplanned === 0n ? 'text-emerald-300' : unplanned < 0n ? 'text-red-300' : 'text-zinc-100'

  return (
    // On wider screens the table breaks out of the app's narrow column to the
    // window's width (less a margin), then sizes to its columns, centered.
    <div className="sm:mx-[calc(50%-50vw+1.5rem)]">
    <div
      role="table"
      aria-label={PLAN_TABLE_ARIA_LABEL}
      // No vertical scroll of its own (a nested one eats the first swipe), and
      // `overflow: clip` rounds the corners without becoming a scroll box, so
      // the header can still pin to the page.
      className={`rounded-2xl bg-zinc-950 ${props.draftBasis ? planDraftClasses.tableRing : 'ring-1 ring-zinc-800'} [overflow:clip] sm:mx-auto sm:w-max sm:max-w-full`}
    >
      <div
        ref={headRef}
        role="rowgroup"
        className="sticky-below-header z-20 overflow-x-auto overscroll-x-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="w-max min-w-full">
          <div role="row" className={`flex min-h-11 items-stretch border-b border-zinc-800 bg-zinc-900${rowEnd(compact)}`}>
            <div role="columnheader" className={`${nameCell} flex items-center bg-zinc-900 px-1.5`}>
              <button
                type="button"
                onClick={props.onOpenView}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-800 px-2 text-[13px] font-semibold text-zinc-200 ring-1 ring-inset ring-zinc-700 hover:bg-zinc-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                <ColumnsIcon />
                {PLAN_VIEW_LABEL}
              </button>
            </div>
            {columns.map((column) =>
              column === props.linkedColumn ? (
                <div key={column} role="columnheader" className={`${cellW(column)} flex shrink-0 items-stretch`}>
                  <button
                    type="button"
                    onClick={props.onOpenLink}
                    aria-label={planLinkedColumnAria(props.linkedRuleName ?? '', PLAN_COLUMN_LABELS[column])}
                    className={`flex w-full items-center justify-end gap-1 ${pad} text-[12px] font-semibold leading-tight text-emerald-300 hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400`}
                  >
                    {/* Centered on the whole label, one line or two. */}
                    <BoltIcon className="size-[1em]" />
                    <FitLabel text={PLAN_COLUMN_LABELS[column]} />
                  </button>
                </div>
              ) : (
                <div
                  key={column}
                  role="columnheader"
                  className={`${numCell(column)} flex items-center justify-end text-[12px] font-semibold leading-tight text-zinc-400`}
                >
                  <span className="whitespace-normal">{PLAN_COLUMN_LABELS[column]}</span>
                </div>
              ),
            )}
          </div>
          <div role="row" className={`flex min-h-11 items-stretch border-b border-zinc-700 bg-zinc-900${rowEnd(compact)}`}>
            <div role="rowheader" className={`${nameCell} flex items-center bg-zinc-900 px-3 text-sm font-bold text-zinc-100`}>
              {PLAN_UNPLANNED_LABEL}
            </div>
            {columns.map((column) => (
              <div
                key={column}
                role="cell"
                className={`${numCell(column)} flex items-center justify-end text-sm font-bold ${unplannedTone}`}
              >
                <CellValue
                  text={cellText(unplanned, column, gross, masked)}
                  was={
                    basis
                      ? cellWasText(unplanned, gross, basis.totals.unplannedUnits, basis.totals.grossCents, column, masked)
                      : null
                  }
                  compact={compact}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div ref={wrapRef} className="relative">
      <div
        ref={bodyRef}
        data-plan-body=""
        className="overflow-x-auto overscroll-x-none"
        onFocus={(e) => copyOver(e.target)?.style.setProperty('visibility', 'hidden')}
        onBlur={(e) => copyOver(e.target)?.style.removeProperty('visibility')}
      >
        <div className="w-max min-w-full">
        {sections.map((section) => (
          <div
            role="rowgroup"
            key={section}
            ref={(el) => {
              if (el) groupRefs.current.set(section, el)
              else groupRefs.current.delete(section)
            }}
            className="mt-2.5"
          >
            {sectionHeader(section, false)}
            <SectionLines
              section={section}
              rows={lines.filter((line) => line.section === section)}
              table={props}
              boxRef={bodyRef}
              pinnedBottom={pinnedBottom}
              nameCell={nameCell}
              numCell={lineCell}
            />
            {section === 'withheld' ? (
              <TotalRow
                label={PLAN_TAKE_HOME_LABEL}
                units={totals.takeHomeUnits}
                basis={basis ? { units: basis.totals.takeHomeUnits, gross: basis.totals.grossCents } : null}
                {...{ columns, gross, masked, compact, nameCell, numCell }}
              />
            ) : null}
          </div>
        ))}
        {sorted && outLines.length > 0 ? (
          <div role="rowgroup" className="mt-2.5 border-t border-zinc-800">
            <SectionLines
              section={null}
              rows={outLines}
              table={props}
              boxRef={bodyRef}
              pinnedBottom={pinnedBottom}
              nameCell={nameCell}
              numCell={lineCell}
            />
          </div>
        ) : null}
        <div className="h-4" />
        </div>
      </div>
      {/* Over the body, under the table's header; only a pinned copy takes touches. */}
      <div className="pointer-events-none absolute inset-0 z-[15]">
        {sections.map((section) => (
          <div
            key={section}
            ref={(el) => {
              if (el) copyBoxes.current.set(section, el)
              else copyBoxes.current.delete(section)
            }}
            className="absolute inset-x-0"
          >
            <div
              ref={(el) => {
                if (el) copies.current.set(section, el)
                else copies.current.delete(section)
              }}
              className="sticky-below-plan-head overflow-x-auto overscroll-x-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <div className="w-max min-w-full">{sectionHeader(section, true)}</div>
            </div>
          </div>
        ))}
      </div>
      </div>
    </div>
    </div>
  )
}

function SectionHeader({
  section,
  subtotal,
  columns,
  gross,
  masked,
  canEdit,
  keepActionRoom,
  compact,
  nameCell,
  numCell,
  onAdd,
  linkedColumn,
  linkedRunCents,
  onOpenLink,
  pinnedCopy,
  basis,
}: {
  section: PlanSection
  /** The plan's subtotal (and ⚡ per-run sum) while a draft is open. */
  basis: { subtotal: bigint; gross: bigint; linkedRunCents: bigint | null } | null
  /** The copy pinned under the table header: works by touch, hidden from screen readers and Tab (the real one is in the table). */
  pinnedCopy: boolean
  subtotal: bigint
  linkedColumn: PlanColumn | null
  /** In the linked column, the Buckets subtotal is the sum of per-run amounts: exactly what moves. */
  linkedRunCents: bigint | null
  onOpenLink: () => void
  columns: readonly PlanColumn[]
  gross: bigint
  masked: boolean
  canEdit: boolean
  /** Locked for someone who could edit: the actions' room stays, so the header keeps its height. */
  keepActionRoom: boolean
  compact: boolean
  nameCell: string
  numCell: (column: PlanColumn) => string
  onAdd: (section: PlanSection) => void
}) {
  // 44pt tall; narrower so the label and both actions fit the name column
  // with the same 12px edge as every other row.
  const actionW = compact ? 'w-7' : 'w-10'
  const actionRoom = <span aria-hidden className={`h-11 ${actionW}`} />
  const showActions = canEdit || keepActionRoom || (section === 'buckets' && linkedColumn)
  return (
    <div
      role={pinnedCopy ? undefined : 'row'}
      aria-hidden={pinnedCopy || undefined}
      data-pinned-section={pinnedCopy ? section : undefined}
      className={`flex min-h-11 items-stretch border-y border-zinc-800 bg-zinc-900${rowEnd(compact)}`}
    >
      <div role="rowheader" className={`${nameCell} flex items-center justify-between bg-zinc-900 pl-3`}>
        <span
          className={`font-bold uppercase text-zinc-400 ${compact ? 'text-[10px] tracking-wide' : 'text-[11px] tracking-wider'}`}
        >
          {PLAN_SECTION_LABELS[section]}
        </span>
        {showActions ? (
          <span className="flex">
            {section === 'buckets' && !canEdit && !linkedColumn ? (
              actionRoom
            ) : section === 'buckets' ? (
              <button
                type="button"
                onClick={onOpenLink}
                tabIndex={pinnedCopy ? -1 : undefined}
                aria-label={PLAN_LINK_BUTTON_ARIA}
                className={`flex h-11 ${actionW} items-center justify-center rounded-lg hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                  linkedColumn ? 'text-emerald-300' : 'text-zinc-500'
                }`}
              >
                <BoltIcon />
              </button>
            ) : null}
            {canEdit ? (
              <button
                type="button"
                onClick={() => onAdd(section)}
                tabIndex={pinnedCopy ? -1 : undefined}
                aria-label={planAddLineAriaLabel(section)}
                className={`flex h-11 ${actionW} items-center justify-center rounded-lg text-emerald-300 hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400`}
              >
                <PlusIcon />
              </button>
            ) : keepActionRoom ? (
              actionRoom
            ) : null}
          </span>
        ) : null}
      </div>
      {columns.map((column) => {
        const perRun = column === linkedColumn && linkedRunCents !== null
        const text = perRun ? formatCellCents(linkedRunCents, masked) : cellText(subtotal, column, gross, masked)
        let was: string | null = null
        if (basis && perRun && basis.linkedRunCents !== null) {
          was = basis.linkedRunCents === linkedRunCents ? null : formatCellCents(basis.linkedRunCents, masked)
        } else if (basis) {
          was = cellWasText(subtotal, gross, basis.subtotal, basis.gross, column, masked)
        }
        return (
          <div
            key={column}
            role="cell"
            className={`${numCell(column)} flex items-center justify-end font-bold ${was === null ? 'text-zinc-200' : planDraftClasses.value}`}
          >
            <CellValue text={text} was={was} compact={compact} />
          </div>
        )
      })}
    </div>
  )
}

function TotalRow({
  label,
  units,
  basis,
  columns,
  gross,
  masked,
  compact,
  nameCell,
  numCell,
}: {
  label: string
  units: bigint
  /** The plan's total while a draft is open. */
  basis: { units: bigint; gross: bigint } | null
  columns: readonly PlanColumn[]
  gross: bigint
  masked: boolean
  compact: boolean
  nameCell: string
  numCell: (column: PlanColumn) => string
}) {
  return (
    <div role="row" className={`mt-2.5 flex min-h-11 items-stretch border-y border-zinc-700 bg-zinc-900${rowEnd(compact)}`}>
      <div role="rowheader" className={`${nameCell} flex items-center bg-zinc-900 px-3 text-sm font-bold text-zinc-100`}>
        {label}
      </div>
      {columns.map((column) => {
        const was = basis ? cellWasText(units, gross, basis.units, basis.gross, column, masked) : null
        return (
          <div
            key={column}
            role="cell"
            className={`${numCell(column)} flex items-center justify-end text-sm font-bold ${was === null ? 'text-zinc-100' : planDraftClasses.value}`}
          >
            <CellValue text={cellText(units, column, gross, masked)} was={was} compact={compact} />
          </div>
        )
      })}
    </div>
  )
}

/** Where a row sits while another line is dragged (see useRowLongPressReorder). */
interface RowDrag {
  /** Long-press handlers for the name button; absent when the line can't move. */
  handlers?: Record<string, unknown>
  /** The grip column: 'none' when lines can't be dragged, 'blank' keeps names aligned. */
  grip: 'none' | 'blank' | 'shown'
  /** Press-and-drag-at-once handlers for the grip; absent while a cell is open. */
  gripHandlers?: Record<string, unknown>
  pending: boolean
  dragging: boolean
  style?: CSSProperties
}

/**
 * One section's lines. Admins reorder them by pressing a line's grip, or by
 * long-pressing its name (the same gestures and hook as the Buckets list); a
 * tap on the name still opens the line.
 */
function SectionLines({
  section,
  rows,
  table,
  boxRef,
  pinnedBottom,
  nameCell,
  numCell,
}: {
  /** None for the one list of lines going out (Largest first), which can't be dragged. */
  section: PlanSection | null
  rows: PlanLine[]
  table: Props
  /** The table's sideways scroller: the drag ghost spans its visible width. */
  boxRef: RefObject<HTMLDivElement | null>
  /** Where the pinned headers end: dragging up scrolls the page from there. */
  pinnedBottom: () => number
  nameCell: string
  numCell: (column: PlanColumn) => string
}) {
  const listRef = useRef<HTMLDivElement>(null)
  // Row heights and the visible table box, measured when a drag starts: names
  // can wrap, so rows differ in height, and the ghost stays inside the table.
  const [measured, setMeasured] = useState<{ heights: number[]; box: DOMRect } | null>(null)
  const ids = rows.map((line) => line.id)
  const canDrag = table.canEdit && !table.sorted
  const dragEnabled = canDrag && rows.length >= 2 && table.editing === null
  // Locked, an admin's rows keep the grip's column (blank): names wrap the same
  // either way, so the lock never changes row heights and jumps the page.
  const keepGripColumn = canDrag || (table.linesLocked && !table.sorted)

  const { pendingBucketId, manualDragBucketId, manualDragRowHeight, manualDragOverlay, manualDragOverIndex, getRowHandlers } =
    useRowLongPressReorder({
      listRef,
      scrollTopInset: pinnedBottom,
      bucketIds: ids,
      onMoveMoney: (id) => {
        const line = rows.find((l) => l.id === id)
        if (line) table.onOpenLine(line)
      },
      onDragReorder: (next) => {
        if (section) table.onReorder(section, next)
      },
      onDragArmed: () => {
        const list = listRef.current
        const box = boxRef.current?.getBoundingClientRect()
        if (!list || !box) return
        const heights = Array.from(list.children).map((row) => row.getBoundingClientRect().height)
        setMeasured({ heights, box })
      },
      onDragEnded: () => setMeasured(null),
      notifyDragStarted: () => {},
      disabled: !dragEnabled,
    })

  const activeIndex = manualDragBucketId ? ids.indexOf(manualDragBucketId) : -1
  const shifting =
    activeIndex >= 0 &&
    manualDragOverIndex !== null &&
    manualDragOverIndex >= 0 &&
    measured !== null &&
    measured.heights.length === ids.length
  const transition = prefersReducedMotion() ? undefined : 'transform 250ms ease'
  const dragged = activeIndex >= 0 ? rows[activeIndex] : null

  return (
    <>
      <div ref={listRef}>
        {rows.map((line, index) => {
          const shift = shifting ? blockShiftY(index, activeIndex, manualDragOverIndex, measured.heights) : 0
          const drag: RowDrag = {
            handlers: dragEnabled ? getRowHandlers(line.id) : undefined,
            grip: !keepGripColumn ? 'none' : canDrag && rows.length >= 2 ? 'shown' : 'blank',
            gripHandlers: dragEnabled ? getRowHandlers(line.id, true) : undefined,
            pending: pendingBucketId === line.id,
            dragging: manualDragBucketId === line.id,
            style: shifting
              ? { transform: shift ? `translateY(${shift}px)` : undefined, transition }
              : undefined,
          }
          return (
            <LineRow
              key={line.id}
              line={line}
              flash={table.flashIds.get(line.id)}
              {...table}
              drag={drag}
              nameCell={nameCell}
              numCell={numCell}
            />
          )
        })}
      </div>
      {dragged && manualDragOverlay && measured
        ? createPortal(
            <div
              aria-hidden="true"
              className="pointer-events-none fixed z-[999] flex items-center rounded-lg bg-zinc-900 pr-3 text-[13px] leading-tight text-zinc-200 shadow-lg ring-2 ring-emerald-400"
              style={{
                left: measured.box.left,
                width: measured.box.width,
                height: manualDragRowHeight ?? undefined,
                top: manualDragOverlay.top,
              }}
            >
              {/* Same grip column and name inset as the row, so it lifts in place. */}
              <span className="flex w-5 shrink-0 justify-center text-zinc-500">
                <GripDots className="h-3.5 w-2" />
              </span>
              <LineLabel name={table.lineName(dragged)} hasNote={table.lineHasNote(dragged)} paidBy={dragged.paidBy} />
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

function LineRow({
  line,
  flash,
  totals,
  columns,
  canEditAmounts,
  draftBasis,
  editing,
  lineName,
  lineHasNote,
  bucketBalance,
  lineHasDetails,
  masked,
  onStartEdit,
  onEditText,
  onCommit,
  onCancel,
  onOpenLine,
  locked,
  linesLocked,
  onLockedTap,
  onToggleSum,
  summed,
  compact,
  drag,
  nameCell,
  numCell,
}: Props & {
  line: PlanLine
  flash: number | undefined
  drag: RowDrag
  nameCell: string
  numCell: (column: PlanColumn) => string
}) {
  const gross = totals.grossCents
  const yearly = lineYearlyUnits(line, gross)
  const planLine = draftBasis?.linesById.get(line.id)
  const planYearly = planLine && draftBasis ? lineYearlyUnits(planLine, draftBasis.totals.grossCents) : null
  const name = lineName(line)
  const pressedWithDrag = useRef(false)

  return (
    // `isolate`: the glow stays inside this row, never over the pinned header.
    // Never a scroll anchor: a line that moves (Largest first) must not drag
    // the page along with it; the browser anchors on a header instead.
    <div
      role="row"
      data-flip-id={line.id}
      style={drag.style}
      className={`relative isolate flex [overflow-anchor:none] min-h-11 items-stretch border-b border-zinc-900 ${drag.dragging ? 'opacity-40' : ''}${rowEnd(compact)}`}
    >
      {flash ? (
        <span key={flash} aria-hidden="true" className="plan-row-flash pointer-events-none absolute inset-0 z-20 bg-emerald-500/20" />
      ) : null}
      <div role="rowheader" className={`${nameCell} flex bg-zinc-950`}>
        {drag.grip === 'none' ? null : (
          // Pointer-only, like long-press: keyboard users move a line from its
          // sheet (Move up / Move down).
          <div
            aria-hidden="true"
            data-reorder-grip=""
            {...drag.gripHandlers}
            className={`flex w-5 shrink-0 select-none items-center justify-center text-zinc-600 [-webkit-touch-callout:none] ${drag.gripHandlers ? 'touch-none cursor-grab active:cursor-grabbing' : ''}`}
          >
            {drag.grip === 'shown' ? <GripDots className="h-3.5 w-2" /> : null}
          </div>
        )}
        {lineHasDetails(line) ? (
          <button
            type="button"
            {...drag.handlers}
            onPointerDownCapture={() => {
              pressedWithDrag.current = Boolean(drag.handlers)
            }}
            onClick={(e) => {
              // A pointer press that started with long-press reorder on opens the
              // line from the press handlers; otherwise (keyboard, or a press that
              // began while a cell was open) this click opens it.
              if (pressedWithDrag.current && e.detail !== 0) return
              onOpenLine(line)
            }}
            aria-label={planLineDetailsAriaLabel(name)}
            className={
              `flex w-full min-w-0 select-none flex-col items-start justify-center gap-0.5 ${drag.grip === 'none' ? 'px-3' : 'pr-3'} py-1.5 text-left text-[13px] leading-tight text-zinc-300 hover:bg-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400 [-webkit-touch-callout:none] ` +
              (drag.pending ? 'bg-zinc-800/70 ring-2 ring-inset ring-emerald-400/45' : '')
            }
          >
            <LineLabel name={name} hasNote={lineHasNote(line)} paidBy={line.paidBy} balance={bucketBalance(line)} masked={masked} />
          </button>
        ) : (
          <span
            onClick={linesLocked ? (e) => onLockedTap(e.currentTarget) : undefined}
            className={`flex w-full min-w-0 flex-col items-start justify-center gap-0.5 ${drag.grip === 'none' ? 'px-3' : 'pr-3'} py-1.5 text-[13px] leading-tight text-zinc-300`}
          >
            <LineLabel name={name} hasNote={false} paidBy={line.paidBy} balance={bucketBalance(line)} masked={masked} />
          </span>
        )}
      </div>
      {columns.map((column) => {
        const isInput = line.unit === column
        const isEditing = editing?.lineId === line.id && editing.column === column
        const text = cellText(yearly, column, gross, masked)
        const was =
          planYearly !== null && draftBasis
            ? cellWasText(yearly, gross, planYearly, draftBasis.totals.grossCents, column, masked)
            : null
        const label = planCellAriaLabel(name, PLAN_COLUMN_LABELS[column])
        const ariaLabel = was === null ? `${label}, ${text}` : planDraftCellAria(label, text, was)
        // The typed value reads brighter than the ones calculated from it; a
        // number the draft changes reads in the draft's color.
        const tone =
          was === null
            ? isInput
              ? 'text-zinc-100'
              : 'text-zinc-400'
            : isInput
              ? planDraftClasses.value
              : planDraftClasses.derivedValue
        const value = <CellValue text={text} was={was} compact={compact} />
        let content: ReactNode
        if (canEditAmounts && isEditing) {
          content = (
            <CellInput
              column={column}
              label={label}
              value={editing.text}
              invalid={editing.invalid}
              returnFocusTo={planCellButtonId(line.id, column)}
              onChange={onEditText}
              onCommit={onCommit}
              onCancel={onCancel}
            />
          )
        } else if (canEditAmounts && canEditColumn(line.section, column)) {
          content = (
            <button
              id={planCellButtonId(line.id, column)}
              type="button"
              onClick={() => onStartEdit(line, column)}
              aria-label={ariaLabel}
              className={`flex min-h-11 w-full items-center justify-end self-stretch rounded-lg ${compact ? 'px-0.5' : 'px-2'} text-right ${tone} hover:bg-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400`}
            >
              {value}
            </button>
          )
        } else if (onToggleSum && column !== 'percent') {
          const picked = summed.has(planSumKey(line.id, column))
          content = (
            <button
              type="button"
              aria-pressed={picked}
              onClick={() => onToggleSum(line.id, column)}
              aria-label={ariaLabel}
              className={
                `flex min-h-11 w-full select-none items-center justify-end self-stretch rounded-lg ${compact ? 'px-0.5' : 'px-2'} text-right focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ` +
                (picked
                  ? 'bg-emerald-500/15 text-emerald-200 ring-1 ring-inset ring-emerald-500/50'
                  : `${tone} hover:bg-zinc-900`)
              }
            >
              {value}
            </button>
          )
        } else {
          content = (
            <span className={(compact ? 'px-0.5 ' : 'px-2 ') + tone}>
              {value}
            </span>
          )
        }
        return (
          <div
            key={column}
            role="cell"
            // Locked: a tap on a number that doesn't add up (%) says why nothing opens.
            onClick={
              locked && canEditColumn(line.section, column) && !(onToggleSum && column !== 'percent')
                ? (e) => onLockedTap(e.currentTarget)
                : undefined
            }
            className={`${numCell(column)} flex items-center justify-end`}
          >
            {content}
          </div>
        )
      })}
    </div>
  )
}

/**
 * A number, and under it, smaller and struck through, the plan's number when a
 * draft changes it. Both fit the row's 44px (Compact too), so rows never grow.
 */
function CellValue({ text, was, compact }: { text: string; was: string | null; compact: boolean }) {
  if (was === null) return <>{text}</>
  return (
    <span className="flex flex-col items-end gap-0.5 leading-none">
      <span>{text}</span>
      <span className={`${compact ? 'text-[9px]' : 'text-[10px]'} font-normal ${planDraftClasses.was}`}>
        <span className="sr-only">{PLAN_DRAFT_WAS_LABEL} </span>
        {was}
      </span>
    </span>
  )
}

function LineLabel({
  name,
  hasNote,
  paidBy,
  balance = null,
  masked = false,
}: {
  name: string
  hasNote: boolean
  paidBy: PlanLine['paidBy']
  balance?: number | null
  masked?: boolean
}) {
  return (
    <>
      <span className="flex max-w-full items-start gap-1">
        <span className="line-clamp-2 break-words">{name}</span>
        {hasNote ? (
          <span role="img" aria-label={PLAN_NOTE_ICON_LABEL} className="mt-0.5 shrink-0 text-zinc-500">
            <NoteIcon />
          </span>
        ) : null}
      </span>
      {paidBy ? <span className="text-[11px] font-semibold text-zinc-400">{PLAN_PAID_BY_LABELS[paidBy]}</span> : null}
      {balance === null ? null : (
        // What's in the bucket now, marked with the Buckets tab's icon; red
        // below $0, like the bucket's own row.
        <span className={`flex items-center gap-1 text-[11px] tabular-nums ${balance < 0 ? 'text-red-500' : 'text-zinc-500'}`}>
          <span role="img" aria-label={PLAN_BUCKET_BALANCE_LABEL} className="flex">
            <BucketIcon className="size-3 shrink-0" />
          </span>
          {formatMoney(balance, masked)}
        </span>
      )}
    </>
  )
}

function CellInput({
  column,
  label,
  value,
  invalid,
  returnFocusTo,
  onChange,
  onCommit,
  onCancel,
}: {
  column: PlanColumn
  label: string
  value: string
  invalid: boolean
  /** The cell's button id: keyboard users land back on it after Enter/Escape. */
  returnFocusTo: string
  onChange: (text: string) => void
  onCommit: (via: 'enter' | 'blur') => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const wrapRef = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const input = ref.current
    if (!input) return
    input.focus()
    input.select()
    // The open input can be wider than its cell and grows left; bring all of
    // it out from under the pinned names (and inside the right edge).
    const scroller = input.closest<HTMLElement>('[data-plan-body]')
    const names = scroller?.querySelector('[role="rowheader"]')
    if (!scroller || !names) return
    const left = names.getBoundingClientRect().right + 4
    const right = scroller.getBoundingClientRect().right - 4
    let box = input.getBoundingClientRect()
    if (box.left < left) scroller.scrollLeft -= left - box.left
    else if (box.right > right) scroller.scrollLeft += box.right - right
    // In the first column there's nothing to scroll back to: grow right instead.
    box = input.getBoundingClientRect()
    if (box.left < left && wrapRef.current) wrapRef.current.style.marginRight = `${box.left - left}px`
  }, [])

  function refocusCell() {
    // After React swaps the input back for the cell's button.
    setTimeout(() => document.getElementById(returnFocusTo)?.focus(), 0)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      onCommit('enter')
      refocusCell()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onCancel()
      refocusCell()
    }
  }

  const isPercent = column === 'percent'
  return (
    // Phones force inputs to 16px (no zoom on focus), so the open input may be
    // wider than its cell; it grows to the left, under the pinned name column.
    <span ref={wrapRef} className="relative z-[5] ml-auto block w-full min-w-[8.5rem]">
      {isPercent ? null : (
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-zinc-500">
          $
        </span>
      )}
      <input
        ref={ref}
        type="text"
        inputMode="decimal"
        enterKeyHint="done"
        aria-label={label}
        aria-invalid={invalid}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => onCommit('blur')}
        onKeyDown={onKeyDown}
        className={
          'h-9 w-full rounded-lg border-0 bg-zinc-950 text-right text-zinc-100 ring-1 ring-inset focus:outline focus:outline-2 ' +
          (invalid ? 'ring-red-500/70 focus:outline-red-400 ' : 'ring-zinc-700 focus:outline-emerald-400 ') +
          (isPercent ? 'pr-6 pl-2' : 'pr-2 pl-5')
        }
      />
      {isPercent ? (
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-zinc-500">
          %
        </span>
      ) : null}
    </span>
  )
}

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

function ColumnsIcon() {
  return (
    <svg {...iconProps} strokeWidth={1.75} className="size-4">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M15 4v16" />
    </svg>
  )
}

/**
 * Right-aligned text that, when it wraps, is only as wide as its longest line.
 * A wrapped box otherwise fills the column, leaving a gap between the bolt and
 * the shorter lines.
 */
function FitLabel({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const box = el?.parentElement
    if (!el || !box) return
    const fit = () => {
      el.style.width = ''
      const range = document.createRange()
      range.selectNodeContents(el)
      const lines = Array.from(range.getClientRects())
      if (lines.length < 2) return
      const left = Math.min(...lines.map((r) => r.left))
      const right = Math.max(...lines.map((r) => r.right))
      el.style.width = `${Math.ceil(right - left)}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    return () => observer.disconnect()
  }, [text])
  return (
    <span ref={ref} className="min-w-0 text-right">
      {text}
    </span>
  )
}

function BoltIcon({ className = 'size-3.5' }: { className?: string }) {
  return (
    <svg {...iconProps} strokeWidth={2} className={`${className} shrink-0`}>
      <path d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg {...iconProps} strokeWidth={2.2} className="size-[18px]">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function NoteIcon() {
  return (
    <svg {...iconProps} strokeWidth={2} className="size-3">
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
      <path d="M14 3v6h6M8 13h8M8 17h5" />
    </svg>
  )
}
