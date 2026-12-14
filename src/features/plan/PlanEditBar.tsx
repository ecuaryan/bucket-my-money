import { PLAN_EDIT_BAR_ABOVE_PEEK_BOTTOM_CLASS, PLAN_EDIT_BAR_STICKY_BOTTOM_CLASS } from '@/components/layout/navLayout'
import { useHideAmounts } from '@/lib/HideAmountsProvider'
import { useSheetBackdropOpen } from '@/hooks/useSheetBackdropOpen'
import { planDraftClasses } from './planDraftClasses'
import {
  PLAN_DRAFT_LABEL,
  PLAN_DRAFT_START_ARIA,
  planDraftPillLabel,
  planDraftReviewAria,
  PLAN_EDIT_BAR_LABEL,
  PLAN_LOCK_LABEL,
  PLAN_REDO_LABEL,
  PLAN_SUM_CLEAR_LABEL,
  PLAN_SUM_SELECTED,
  PLAN_UNDO_LABEL,
} from '@/lib/brand'

/**
 * The lock, the draft, and while unlocked, undo and redo for typed numbers. It sits in its
 * own spot under the table and is natively sticky to the bottom of the screen,
 * so it floats over the table while the table runs past the screen and rests
 * in its spot at the table's end, never over what comes after. Its left edge
 * stays put (a slot as wide as its widest usual state, centered; on narrow
 * phones, the left edge): what it gains or loses grows to the right, so the
 * lock and undo/redo never slide out from under a tap. Read-only (locked, or a shared member, who has no lock), the
 * numbers tapped in the table add up here, beside the lock that says why a tap
 * adds instead of editing. **Draft** starts the household's draft, and while
 * one is open, counts its changes and opens the review sheet.
 */
export function PlanEditBar({
  hidden,
  locked,
  canUndo,
  canRedo,
  onToggleLock,
  onUndo,
  onRedo,
  showLock = true,
  sum = null,
  onClearSum,
  draftCount,
  onDraft,
}: {
  /** Out of sight but still holding its spot, so nothing below moves. */
  hidden: boolean
  locked: boolean
  canUndo: boolean
  canRedo: boolean
  onToggleLock: () => void
  onUndo: () => void
  onRedo: () => void
  /** Admins, and any adult while a draft is open (a shared member can only read the plan itself). */
  showLock?: boolean
  /** The running total of tapped cells, once there's one (count and formatted total). */
  sum?: { count: number; total: string } | null
  onClearSum?: () => void
  /** The open draft's change count; null with no draft open. */
  draftCount: number | null
  /** Start a draft, or with one open, review it. */
  onDraft: () => void
}) {
  // Like Peek: out of the way while a sheet is up.
  const sheetOpen = useSheetBackdropOpen()
  // A total or an open draft makes the pill wide enough to reach Peek's
  // corner, so while Peek shows it always rests above Peek: never a hop up
  // when the pill widens.
  const { hidden: amountsHidden, hasPeekTarget } = useHideAmounts()
  const bottom = amountsHidden && hasPeekTarget ? PLAN_EDIT_BAR_ABOVE_PEEK_BOTTOM_CLASS : PLAN_EDIT_BAR_STICKY_BOTTOM_CLASS
  const draftOpen = draftCount !== null
  // Beside a total, the Draft button keeps only its icon, so the pill fits a phone.
  const draftText = sum ? null : draftOpen ? planDraftPillLabel(draftCount) : PLAN_DRAFT_LABEL

  return (
    // z-25: over the table and its pinned headers (20), under the app's header
    // and bottom nav (APP_CHROME_Z_INDEX, 30) as it scrolls up past them.
    <div
      className={`pointer-events-none sticky z-[25] mt-3 flex justify-center ${bottom} ${hidden || sheetOpen ? 'invisible' : ''}`}
    >
      {/* The slot: as wide as the pill's widest usual state (an open draft
          with undo/redo, or a total), so its left edge never moves. */}
      <div className="flex min-w-[min(21.25rem,100%)] justify-start">
        <div
          role="group"
          aria-label={PLAN_EDIT_BAR_LABEL}
          className="pointer-events-auto flex items-center rounded-full bg-zinc-900/95 p-1 shadow-lg ring-1 ring-zinc-700 backdrop-blur"
        >
          {showLock ? (
            <button
              type="button"
              aria-label={PLAN_LOCK_LABEL}
              aria-pressed={locked}
              onClick={onToggleLock}
              className={`${buttonClass} ${locked ? 'bg-zinc-800 text-amber-300' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              {locked ? <LockIcon /> : <UnlockIcon />}
            </button>
          ) : null}
          {showLock ? <Divider /> : null}
          <button
            type="button"
            aria-label={draftOpen ? planDraftReviewAria(draftCount) : PLAN_DRAFT_START_ARIA}
            onClick={onDraft}
            className={`flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-sm font-semibold tabular-nums transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
              draftText ? 'px-3.5' : 'w-11'
            } ${draftOpen ? planDraftClasses.pillOpen : 'text-zinc-300 hover:text-white'}`}
          >
            <DraftIcon />
            {draftOpen && draftText ? <DraftCountLabel text={draftText} /> : draftText}
          </button>
          {sum ? (
            <>
              <Divider />
              <p className="whitespace-nowrap pl-2 text-sm tabular-nums text-zinc-400">
                <span className="font-semibold text-zinc-100">{sum.count}</span> {PLAN_SUM_SELECTED} ·{' '}
                <span className="font-semibold text-zinc-100">{sum.total}</span>
              </p>
              <button
                type="button"
                aria-label={PLAN_SUM_CLEAR_LABEL}
                onClick={onClearSum}
                className={`${buttonClass} text-zinc-400 hover:text-zinc-200`}
              >
                <ClearIcon />
              </button>
            </>
          ) : null}
          {locked || !showLock ? null : (
            <>
              <Divider />
              <button
                type="button"
                aria-label={PLAN_UNDO_LABEL}
                // aria-disabled, not disabled: a tap that empties the history
                // keeps focus on the button instead of dropping it to the page.
                aria-disabled={!canUndo}
                onClick={canUndo ? onUndo : undefined}
                className={`${buttonClass} ${canUndo ? stepOn : stepOff}`}
              >
                <UndoIcon />
              </button>
              <button
                type="button"
                aria-label={PLAN_REDO_LABEL}
                aria-disabled={!canRedo}
                onClick={canRedo ? onRedo : undefined}
                className={`${buttonClass} ${canRedo ? stepOn : stepOff}`}
              >
                <RedoIcon />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * An open draft's label, as wide as its widest usual count ("No changes", or
 * up to 99), so undo and redo beside it stay put as the count changes.
 */
function DraftCountLabel({ text }: { text: string }) {
  return (
    <span className="grid">
      {[planDraftPillLabel(0), planDraftPillLabel(88)].map((sizer) => (
        <span key={sizer} aria-hidden="true" className="invisible col-start-1 row-start-1">
          {sizer}
        </span>
      ))}
      <span className="col-start-1 row-start-1 text-left">{text}</span>
    </span>
  )
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-zinc-700" />
}

const stepOn = 'text-zinc-200 hover:text-white'
const stepOff = 'cursor-default text-zinc-600'

const buttonClass =
  'flex size-11 items-center justify-center rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400'

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  className: 'size-5',
} as const

function LockIcon() {
  return (
    <svg {...iconProps}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  )
}

function UnlockIcon() {
  return (
    <svg {...iconProps}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 7.75-1.4" />
    </svg>
  )
}

/** A page with a pencil: numbers proposed, not yet on the plan. */
function DraftIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
      <path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z" />
    </svg>
  )
}

function ClearIcon() {
  return (
    <svg {...iconProps}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

function UndoIcon() {
  return (
    <svg {...iconProps}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  )
}

function RedoIcon() {
  return (
    <svg {...iconProps}>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </svg>
  )
}
