import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import { ListSkeleton } from '@/components/ui/ListSkeleton'
import { LoadErrorPanel } from '@/components/ui/LoadErrorPanel'
import { TapHint } from '@/components/ui/TapHint'
import { PlanEditBar } from '@/features/plan/PlanEditBar'
import {
  EMPTY_PLAN_DRAFT_HISTORY,
  keepPlanDraftHistory,
  keepPlanHistory,
  openPlanDraftHistory,
  openPlanHistory,
  planDraftHistoryFor,
  recordStep,
  returnStep,
  takeStep,
  type PlanAmount,
  type PlanAmountStep,
  type PlanUndoHistory,
} from '@/lib/planUndo'
import { usePostgresChanges, type PostgresChangePayload } from '@/hooks/usePostgresChanges'
import { useHideAmounts } from '@/lib/HideAmountsProvider'
import { HIDDEN_MONEY_LABEL } from '@/lib/formatMoney'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase'
import { formatErrorMessage } from '@/lib/errorMessage'
import {
  deleteBucket,
  humaniseBucketWriteError,
  renameBucket,
  updateBucketNotes,
  validateBucketNameForList,
} from '@/lib/buckets'
import {
  PLAN_ADD_INCOME_LABEL,
  PLAN_EMPTY_BODY,
  PLAN_EMPTY_VALUE,
  PLAN_LOADING_ARIA_LABEL,
  PLAN_LOAD_ERROR_TITLE,
  PLAN_RELOAD_ERROR,
  PLAN_TAB_LABEL,
  PLAN_LOCKED_NOTICE,
  PLAN_NOTES_ADD_LABEL,
  PLAN_NOTES_EDIT_LABEL,
  PLAN_NOTES_TITLE,
  planStepAnnouncement,
} from '@/lib/brand'
import {
  cellCents,
  lineYearlyUnits,
  planTotals,
  type PlanAmount as PlanMathAmount,
  type PlanSection as Section,
} from '@/lib/planMath'
import {
  EMPTY_PLAN_DRAFT,
  planDraftChangedIds,
  planDraftChanges,
  planLinesWithDraft,
  samePlanAmount,
  withDraftAmount,
  type PlanDraft,
} from '@/lib/planDraft'
import { autoOrganizeDisplayName, fetchAutoOrganizes, type AutoOrganizeWithDetails } from '@/lib/autoOrganize'
import {
  addPlanLine,
  applyPlanDraft,
  deletePlanLine,
  discardPlanDraft,
  fetchPlanWithDraft,
  fetchPlanNotes,
  fetchPlanRuleId,
  isPlanLinkableRule,
  linkPlanRule,
  movedSectionIds,
  planColumnForRule,
  planLineOnlyMoved,
  PLAN_COLUMNS,
  readPlanView,
  reorderPlanLines,
  setPlanDraftAmount,
  setPlanLineAmount,
  PlanDraftOpenError,
  setPlanNotes,
  startPlanDraft,
  updatePlanLineDetails,
  withSectionOrder,
  writePlanView,
  type PlanColumn,
  type PlanLine,
  type PlanViewPrefs,
} from '@/lib/plan'
import type { Database } from '@/types/database'
import PlanTable, { type PlanDraftBasis } from './PlanTable'
import GiftBudgetsSection from '@/features/giftBudgets/GiftBudgetsSection'
import {
  PlanAddLineSheet,
  PlanDraftSheet,
  PlanLineSheet,
  PlanLinkSheet,
  PlanNotesSheet,
  PlanViewSheet,
  type AddLineValues,
  type LineDetailsValues,
  type PlanDraftReviewRow,
  type PlanLinkRule,
} from './PlanSheets'
import { prefersReducedMotion } from '@/lib/motion'
import {
  cellInputText,
  formatCellCents,
  inHeldOrder,
  largestFirst,
  parseCellInput,
  planSumKey,
  planSumTotal,
  type PlanCellEdit,
} from './planCells'

type Bucket = Database['public']['Tables']['buckets']['Row']

/** A change made on this device within this window doesn't flash. */
const OWN_CHANGE_WINDOW_MS = 4000
const FLASH_MS = 1600
/** The bottom nav and the edit pill over it: a line under them isn't in view. */
const BOTTOM_CHROME_PX = 150
const SECTION_HEADER_PX = 44
/** Largest first: how long the order holds still after the last tap or edit. */
const SETTLE_MS = 400
/** A re-sorted line slides to its new place in this long. */
const SLIDE_MS = 240

function lineAmount(line: PlanLine): PlanAmount {
  return { unit: line.unit, value: (line.unit === 'percent' ? line.percentBp : line.amountCents) ?? 0n }
}

/** A typed amount (unit and value) as a line stores it. */
function storedAmount({ unit, value }: PlanAmount): PlanMathAmount {
  return unit === 'percent'
    ? { unit, percentBp: value, amountCents: null }
    : { unit, amountCents: value, percentBp: null }
}

interface Props {
  familyId: string
  memberId: string
  accessToken: string | null
  isAdmin: boolean
  /** The household's buckets (bucket lines show their bucket's name and notes). */
  buckets: readonly Bucket[]
  /** False while the bucket list is still loading. */
  bucketsReady?: boolean
  /** A bucket was created, renamed or annotated from Plan. */
  onBucketsChanged: () => void
  /** Switch to the Auto-bucket tab. */
  onOpenAutoBucket: () => void
  /** The linked rule changed (the Auto-bucket tab should reload). */
  onLinkChanged: () => void
  /** The household has the `gift_budgets` flag: Gift budgets show under Notes. */
  giftBudgetsEnabled?: boolean
  /** Show the gift budget on this bucket (a bucket's Gift list); a new nonce asks again. */
  giftFocus?: { bucketId: string; nonce: number } | null
  /** The buckets gift budgets use, whenever they load. */
  onGiftBucketsChange?: (bucketIds: string[]) => void
}


/**
 * The Plan tab (docs/PLAN.md). Admins edit; shared members view, and change
 * numbers through the household's draft (§ Drafts).
 */
export default function PlanSection({
  familyId,
  memberId,
  accessToken,
  isAdmin,
  buckets,
  onBucketsChanged,
  onOpenAutoBucket,
  onLinkChanged,
  giftBudgetsEnabled = false,
  bucketsReady = true,
  giftFocus = null,
  onGiftBucketsChange,
}: Props) {
  const { formatMoney } = useHideAmounts()
  const masked = formatMoney(0) === HIDDEN_MONEY_LABEL

  // The plan as it is; while a draft is open, the table shows `viewLines`.
  const [lines, setLines] = useState<PlanLine[] | null>(null)
  const [draft, setDraft] = useState<PlanDraft | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [view, setView] = useState<PlanViewPrefs>(() => readPlanView(memberId))
  const [editing, setEditingState] = useState<PlanCellEdit | null>(null)
  // Mirrors `editing` so Enter-then-blur (or Escape-then-blur) can't commit twice
  // through a stale closure: commit and cancel take the edit out of here first.
  const editingRef = useRef<PlanCellEdit | null>(null)
  function setEditing(next: PlanCellEdit | null) {
    editingRef.current = next
    setEditingState(next)
  }
  const [addSection, setAddSection] = useState<Section | null>(null)
  const [openLineId, setOpenLineId] = useState<string | null>(null)
  const [viewOpen, setViewOpen] = useState(false)
  // Lines glowing now, each with a count that restarts its glow when it changes again.
  const [flashIds, setFlashIds] = useState<ReadonlyMap<string, number>>(new Map())
  const [rules, setRules] = useState<AutoOrganizeWithDetails[]>([])
  const [planRuleId, setPlanRuleId] = useState<string | null>(null)
  // The first link/notes read has finished (or failed): until then the
  // skeleton stays, so the linked column and the notes don't land a moment
  // after the table and move it.
  const [linkReady, setLinkReady] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [notes, setNotes] = useState<string | null>(null)
  const [notesOpen, setNotesOpen] = useState(false)
  // Typed number changes to step back and forward through, kept while the app is open.
  const [history, setHistory] = useState(() => openPlanHistory(memberId))
  useEffect(() => keepPlanHistory(memberId, history), [memberId, history])
  // A draft's typed changes have their own history, which ends with the draft.
  const [draftSteps, setDraftSteps] = useState(() => openPlanDraftHistory(memberId))
  useEffect(() => keepPlanDraftHistory(memberId, draftSteps), [memberId, draftSteps])
  const draftHistory = draftSteps.history
  const setDraftHistory = useCallback(
    (next: SetStateAction<PlanUndoHistory>) =>
      setDraftSteps((s) => ({ ...s, history: typeof next === 'function' ? next(s.history) : next })),
    [],
  )
  // Which draft is open (when it started), so its history never outlives it.
  const [draftStartedAt, setDraftStartedAt] = useState<string | null>(null)
  useEffect(() => {
    if (draftStartedAt) setDraftSteps((s) => planDraftHistoryFor(s, draftStartedAt))
  }, [draftStartedAt])
  const [announcement, setAnnouncement] = useState('')

  const ownChanges = useRef(new Map<string, number>())
  const lastOwnAdd = useRef(0)
  const pendingFlash = useRef(new Set<string>())
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flashTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const flashCount = useRef(0)

  // Each load (and each local write) takes a new number; a load that finishes
  // after a newer one started is dropped, so a slow read never puts an old
  // value back on screen over a fresher edit.
  const loadSeq = useRef(0)
  const hasLoaded = useRef(false)
  const reorderQueue = useRef<Promise<void>>(Promise.resolve())
  const reordersPending = useRef(0)
  const amountQueue = useRef<Promise<void>>(Promise.resolve())
  const amountsPending = useRef(0)
  const sectionRef = useRef<HTMLElement>(null)

  const flash = useCallback((id: string) => {
    // A line that changes again while still glowing glows afresh, for the full time.
    flashCount.current += 1
    const count = flashCount.current
    setFlashIds((prev) => new Map(prev).set(id, count))
    clearTimeout(flashTimers.current.get(id))
    flashTimers.current.set(
      id,
      setTimeout(() => {
        flashTimers.current.delete(id)
        setFlashIds((prev) => {
          const next = new Map(prev)
          next.delete(id)
          return next
        })
      }, FLASH_MS),
    )
  }, [])

  const load = useCallback(async (): Promise<boolean> => {
    const seq = ++loadSeq.current
    try {
      const next = await fetchPlanWithDraft()
      if (seq !== loadSeq.current) return false
      setLines(next.lines)
      setDraft(next.draft)
      setDraftStartedAt(next.draftStartedAt)
      // Remote changes glow once their numbers are on screen, whichever load
      // (realtime or after a local write) brings them.
      for (const id of pendingFlash.current) flash(id)
      pendingFlash.current.clear()
      setLoadError(null)
      hasLoaded.current = true
      return true
    } catch (e) {
      if (seq !== loadSeq.current) return false
      if (hasLoaded.current) toast.error(PLAN_RELOAD_ERROR)
      else setLoadError(formatErrorMessage(e))
      return false
    }
  }, [flash])
  function invalidateLoads() {
    loadSeq.current += 1
  }

  // The linked rule and the household's rules (for the link picker). A failed
  // read just shows no link; it never blocks the plan.
  const loadLink = useCallback(async () => {
    try {
      const [ruleId, allRules, planNotes] = await Promise.all([
        fetchPlanRuleId(),
        fetchAutoOrganizes(),
        fetchPlanNotes(),
      ])
      setPlanRuleId(ruleId)
      setRules(allRules)
      setNotes(planNotes)
    } catch {
      // keep what we had
    } finally {
      setLinkReady(true)
    }
  }, [])

  useEffect(() => {
    void loadLink()
  }, [loadLink])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const timers = flashTimers.current
    return () => {
      if (reloadTimer.current) clearTimeout(reloadTimer.current)
      for (const t of timers.values()) clearTimeout(t)
    }
  }, [])

  function markOwn(id: string) {
    ownChanges.current.set(id, Date.now())
  }
  function isOwn(id: string): boolean {
    const at = ownChanges.current.get(id)
    return at !== undefined && Date.now() - at < OWN_CHANGE_WINDOW_MS
  }

  const onRealtime = useCallback(
    (payload: PostgresChangePayload) => {
      if (payload.table === 'plans' || payload.table === 'auto_organizes') void loadLink()
      if (payload.table === 'plan_draft_lines') {
        // A number the other phone changed in the draft (or took back out).
        const row = (payload.eventType === 'DELETE' ? payload.old : payload.new) as { line_id?: string }
        if (row.line_id && !isOwn(row.line_id)) pendingFlash.current.add(row.line_id)
      }
      if (payload.table === 'plan_lines' && payload.eventType !== 'DELETE') {
        const id = (payload.new as { id?: string }).id
        const ownAdd = payload.eventType === 'INSERT' && Date.now() - lastOwnAdd.current < OWN_CHANGE_WINDOW_MS
        const onlyMoved =
          payload.eventType === 'UPDATE' &&
          planLineOnlyMoved(payload.old as Record<string, unknown>, payload.new as Record<string, unknown>)
        if (id && !isOwn(id) && !ownAdd && !onlyMoved) pendingFlash.current.add(id)
      }
      if (reloadTimer.current) clearTimeout(reloadTimer.current)
      reloadTimer.current = setTimeout(() => {
        // Our own saves still queued: their reload, once the last lands, brings
        // this change in too. Loading now could show a value about to be replaced.
        if (amountsPending.current > 0 || reordersPending.current > 0) return
        void load()
      }, 150)
    },
    [load, loadLink],
  )

  const realtimeSpecs = useMemo(
    () => [
      { event: '*' as const, table: 'plan_lines', filter: `family_id=eq.${familyId}` },
      { event: '*' as const, table: 'plans', filter: `family_id=eq.${familyId}` },
      { event: '*' as const, table: 'plan_draft_lines', filter: `family_id=eq.${familyId}` },
      { event: '*' as const, table: 'auto_organizes', filter: `family_id=eq.${familyId}` },
    ],
    [familyId],
  )
  usePostgresChanges(accessToken, `plan:${familyId}`, realtimeSpecs, onRealtime)

  const bucketsById = useMemo(() => new Map(buckets.map((b) => [b.id, b])), [buckets])
  // What's in a Buckets line's bucket now, from the same list the Buckets tab
  // shows (and keeps live).
  const bucketBalance = useCallback(
    (line: PlanLine) => {
      const bucket = line.bucketId ? bucketsById.get(line.bucketId) : undefined
      return bucket ? Number(bucket.allocated_amount) : null
    },
    [bucketsById],
  )
  const lineName = useCallback(
    (line: PlanLine) =>
      line.bucketId ? bucketsById.get(line.bucketId)?.name ?? PLAN_EMPTY_VALUE : line.name ?? '',
    [bucketsById],
  )
  const lineNotes = useCallback(
    (line: PlanLine) => (line.bucketId ? bucketsById.get(line.bucketId)?.notes ?? null : line.notes),
    [bucketsById],
  )

  const draftOpen = draft !== null
  // The table's lines: the plan with the draft's numbers swapped in.
  const viewLines = useMemo(() => (lines && draft ? planLinesWithDraft(lines, draft) : lines), [lines, draft])
  const totals = useMemo(() => planTotals(viewLines ?? []), [viewLines])
  const basisTotals = useMemo(() => planTotals(lines ?? []), [lines])
  const planLinesById = useMemo(() => new Map((lines ?? []).map((l) => [l.id, l])), [lines])
  const draftBasis: PlanDraftBasis | null = useMemo(
    () => (draftOpen && lines ? { lines, linesById: planLinesById, totals: basisTotals } : null),
    [draftOpen, lines, planLinesById, basisTotals],
  )
  // Every line whose number the draft changes: what the pill counts and the review lists.
  const changedIds = useMemo(() => (lines && draft ? planDraftChangedIds(lines, draft) : []), [lines, draft])

  const linkedRule = rules.find((r) => r.id === planRuleId) ?? null
  const linkedColumn = linkedRule ? planColumnForRule(linkedRule) : null
  const linkableRules: PlanLinkRule[] = rules
    .filter(isPlanLinkableRule)
    .map((r) => ({
      id: r.id,
      name: autoOrganizeDisplayName(r),
      cadenceSummary: r.cadenceSummary,
      bucketCount: new Set(r.lines.map((l) => l.bucket_id)).size,
    }))
  const planBucketCount = (lines ?? []).filter((l) => l.section === 'buckets').length
  // What the linked rule moves each run: the same floors the sync writes, from
  // the plan itself (a draft changes the rule only once applied).
  const linkedRun = { cents: 0n, count: 0 }
  if (linkedColumn) {
    for (const line of lines ?? []) {
      if (line.section !== 'buckets' || !line.bucketId) continue
      const perRun = cellCents(lineYearlyUnits(line, basisTotals.grossCents), linkedColumn)
      if (perRun >= 1n) {
        linkedRun.cents += perRun
        linkedRun.count += 1
      }
    }
  }

  async function changeLink(ruleId: string | null) {
    // Linking may copy the rule's buckets in: those new rows are ours, no glow.
    lastOwnAdd.current = Date.now()
    await linkPlanRule(ruleId)
    await Promise.all([load(), loadLink()])
    onLinkChanged()
  }
  const columns = PLAN_COLUMNS.filter((c) => !view.hiddenColumns.includes(c))
  // Who can type numbers: admins, and any adult while a draft is open. They
  // have the lock; locked, taps add up instead.
  const hasLock = isAdmin || draftOpen
  const locked = hasLock && view.locked
  const canEditAmounts = hasLock && !view.locked
  // The plan's lines themselves (add, delete, rename, reorder, link) stay an
  // unlocked admin's, draft or not.
  const canEdit = isAdmin && !view.locked
  // An open cell whose line was deleted (or editing locked) is no longer open;
  // otherwise it would keep drag-to-reorder off everywhere.
  const liveEditing =
    editing && canEditAmounts && (lines ?? []).some((l) => l.id === editing.lineId) ? editing : null
  // Losing the right to type (locked, or a shared member's draft ended)
  // closes the cell for good, so it never reopens later with old text.
  useEffect(() => {
    if (canEditAmounts) return
    editingRef.current = null
    setEditingState(null)
  }, [canEditAmounts])

  // Largest first (View). While a cell is open or a finger is on the table the
  // order holds still, so a row never moves under a tap; a moment after, it
  // settles and a line that moved slides to its new place.
  const sorted = view.largestFirst
  const [pressing, setPressing] = useState(false)
  const busy = sorted && (liveEditing !== null || pressing)
  const [heldIds, setHeldIds] = useState<string[] | null>(null)
  const sortedLines = useMemo(
    () => (viewLines && sorted ? largestFirst(viewLines, totals.grossCents) : viewLines),
    [viewLines, sorted, totals.grossCents],
  )
  const shownLines = useMemo(
    () => (sortedLines && sorted && heldIds ? inHeldOrder(sortedLines, heldIds) : sortedLines),
    [sortedLines, sorted, heldIds],
  )
  const sortedIds = useRef<string[]>([])
  useLayoutEffect(() => {
    sortedIds.current = sortedLines?.map((l) => l.id) ?? []
  }, [sortedLines])
  useLayoutEffect(() => {
    if (!sorted) {
      setHeldIds(null)
      return
    }
    if (busy) {
      // Hold what's on screen now (nothing has moved since it was sorted).
      setHeldIds((held) => held ?? sortedIds.current)
      return
    }
    if (!heldIds) return
    const timer = setTimeout(() => setHeldIds(null), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [sorted, busy, heldIds])
  useEffect(() => {
    if (!pressing) return
    const release = () => setPressing(false)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [pressing])

  // Where each line's row was, to slide re-sorted rows from there, and a line
  // just changed here that should be shown where it lands.
  const rowTops = useRef(new Map<string, number>())
  const shownOrder = useRef('')
  const revealWhenSorted = useRef<{ id: string; always: boolean } | null>(null)
  useLayoutEffect(() => {
    const rows = sectionRef.current?.querySelectorAll<HTMLElement>('[role="row"][data-flip-id]') ?? []
    const before = rowTops.current
    const after = new Map<string, number>()
    for (const row of rows) after.set(row.dataset.flipId ?? '', row.offsetTop)
    rowTops.current = after
    const order = shownLines?.map((l) => l.id).join(',') ?? ''
    const reordered = order !== shownOrder.current
    shownOrder.current = order
    if (!sorted) return

    if (reordered && !prefersReducedMotion()) {
      const background = getComputedStyle(sectionRef.current?.querySelector('[role="rowheader"]') ?? document.body).backgroundColor
      for (const row of rows) {
        const id = row.dataset.flipId ?? ''
        const dy = (before.get(id) ?? 0) - (after.get(id) ?? 0)
        if (!before.has(id) || dy === 0) continue
        // Opaque while sliding, so passing rows never show through each other.
        const still = { backgroundColor: background, zIndex: id === revealWhenSorted.current?.id ? 2 : 1 }
        row.animate(
          [
            { ...still, transform: `translateY(${dy}px)` },
            { ...still, transform: 'none' },
          ],
          { duration: SLIDE_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        )
      }
    }

    const pending = revealWhenSorted.current
    if (!pending || heldIds) return
    revealWhenSorted.current = null
    const moved = (before.get(pending.id) ?? 0) !== (after.get(pending.id) ?? 0)
    if (moved) {
      flash(pending.id)
      setTimeout(() => revealLine(pending.id), SLIDE_MS)
    } else if (pending.always) {
      revealLine(pending.id)
    }
  }, [shownLines, sorted, heldIds, view.compact, flash])

  // Tapping a number while editing is locked says why nothing opens, in a hint
  // on what was tapped. Each tap shows it fresh (the key replays its entrance).
  const [lockedHint, setLockedHint] = useState<{ anchor: HTMLElement; key: number } | null>(null)
  const lockedHintKey = useRef(0)
  function showLockedHint(target: HTMLElement) {
    lockedHintKey.current += 1
    setLockedHint({ anchor: target, key: lockedHintKey.current })
  }

  // Read-only (locked, or a shared member outside a draft): tapped numbers add up in the pill.
  const [summed, setSummed] = useState<ReadonlySet<string>>(() => new Set())
  const sumOn = !canEditAmounts && (viewLines?.length ?? 0) > 0
  // Taps turning back into edits (unlocked, or a draft opened) end the total.
  useEffect(() => {
    if (!sumOn) setSummed((prev) => (prev.size === 0 ? prev : new Set()))
  }, [sumOn])
  const sum = useMemo(
    () => (sumOn && viewLines ? planSumTotal(viewLines, summed, columns, totals.grossCents) : null),
    [sumOn, viewLines, summed, columns, totals.grossCents],
  )
  const toggleSum = useCallback((lineId: string, column: PlanColumn) => {
    setSummed((prev) => {
      const next = new Set(prev)
      const key = planSumKey(lineId, column)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }, [])

  function changeView(next: PlanViewPrefs) {
    setView(next)
    writePlanView(memberId, next)
  }

  function startEdit(line: PlanLine, column: PlanColumn) {
    // While Hide amounts is on, opening a cell would reveal the real number.
    if (masked) return
    const text = cellInputText(line, column, totals.grossCents)
    setEditing({ lineId: line.id, column, text, initial: text, invalid: false, inDraft: draftOpen })
  }

  function cancelEdit() {
    setEditing(null)
  }

  /**
   * Commit the open cell. Empty text cancels. Invalid text stays open and is
   * marked invalid on Enter; leaving the cell (blur) with invalid text reverts.
   */
  async function commitEdit(via: 'enter' | 'blur') {
    const edit = editingRef.current
    if (!edit || !lines) return
    if (!canEditAmounts) {
      setEditing(null)
      return
    }
    const text = edit.text.trim()
    if (text === '') {
      setEditing(null)
      return
    }
    const value = parseCellInput(edit.column, text)
    if (value === null) {
      setEditing(via === 'enter' ? { ...edit, invalid: true } : null)
      return
    }
    setEditing(null)
    const line = viewLines?.find((l) => l.id === edit.lineId)
    if (!line) return
    // Tapping a cell stores nothing; only a new typed value does (no drift).
    // Compare with what the cell opened with, not with the line now: if the
    // other person changed it meanwhile, leaving the cell must not undo that.
    if (text === edit.initial.trim()) return

    const amount: PlanAmount = { unit: edit.column, value }
    // A cell opened in a draft never writes to the plan, even if the other
    // phone has since applied or discarded it: the number starts a new draft.
    const inDraft = edit.inDraft || draftOpen
    // A draft keeps numbers, not how they were typed: the same yearly amount
    // in another column changes nothing.
    if (inDraft && samePlanAmount(line, storedAmount(amount))) return
    const change: PlanAmountStep = { lineId: line.id, before: lineAmount(line), after: amount }
    const record = inDraft ? setDraftHistory : setHistory
    record((h) => recordStep(h, change))
    // Sorted, the line may move: it glows and stays in view where it lands.
    if (sorted) revealWhenSorted.current = { id: line.id, always: false }
    const savedTo = await saveAmount(line.id, amount, inDraft)
    if (savedTo === null) record((h) => returnStep(h, change, 'record'))
    else if (savedTo === 'draft' && !inDraft) {
      // A draft opened before this phone heard: the step is the draft's.
      setHistory((h) => returnStep(h, change, 'record'))
      setDraftHistory((h) => recordStep(h, change))
    }
  }

  /**
   * Show a line's new number at once, then save it: to the draft while one is
   * open, else to the plan. Saves run one after another, so quick Undo taps
   * land in the order they were made, and the plan reloads once the last is
   * done (never stepping back through older values). Returns where it saved,
   * or null if it didn't.
   */
  async function saveAmount(lineId: string, amount: PlanAmount, inDraft: boolean): Promise<'plan' | 'draft' | null> {
    const { unit, value } = amount
    const stored = storedAmount(amount)
    invalidateLoads()
    if (inDraft) {
      const planLine = planLinesById.get(lineId)
      // The other phone may have just ended the draft: saving starts a new one.
      if (planLine) setDraft((prev) => withDraftAmount(prev ?? EMPTY_PLAN_DRAFT, planLine, stored))
    } else {
      setLines((prev) => prev?.map((l) => (l.id === lineId ? { ...l, ...stored } : l)) ?? prev)
    }
    markOwn(lineId)
    amountsPending.current += 1
    let savedTo: 'plan' | 'draft' = inDraft ? 'draft' : 'plan'
    const save = amountQueue.current.then(async () => {
      if (inDraft) return setPlanDraftAmount(lineId, unit, value)
      try {
        await setPlanLineAmount(lineId, unit, value)
      } catch (e) {
        // A draft opened (on the other phone) before this one heard: while
        // it's open the plan's numbers change only through it.
        if (!(e instanceof PlanDraftOpenError)) throw e
        savedTo = 'draft'
        await setPlanDraftAmount(lineId, unit, value)
      }
    })
    amountQueue.current = save.catch(() => {})
    let saved = true
    try {
      await save
    } catch (e) {
      saved = false
      toast.error(formatErrorMessage(e))
    }
    amountsPending.current -= 1
    if (amountsPending.current === 0) void load()
    return saved ? savedTo : null
  }

  const linesById = useMemo(() => new Map((viewLines ?? []).map((l) => [l.id, l])), [viewLines])
  const currentAmount = useCallback(
    (id: string) => {
      const line = linesById.get(id)
      return line ? lineAmount(line) : null
    },
    [linesById],
  )
  // Enabled only when a tap would change something: steps the other person
  // has since overwritten don't count. A draft steps through its own history.
  const steps = draftOpen ? draftHistory : history
  const setSteps = draftOpen ? setDraftHistory : setHistory
  const canUndo = takeStep(steps, 'undo', currentAmount).apply !== null
  const canRedo = takeStep(steps, 'redo', currentAmount).apply !== null

  async function step(direction: 'undo' | 'redo') {
    const result = takeStep(steps, direction, currentAmount)
    setSteps(result.history)
    const line = result.apply ? linesById.get(result.apply.step.lineId) : undefined
    if (!result.apply || !line) return
    const { step: change, amount } = result.apply
    // Like a sheet moving to the undone cell: the line glows, and comes into
    // view if it's off screen, so it's clear what changed.
    flash(line.id)
    if (sorted) revealWhenSorted.current = { id: line.id, always: true }
    else requestAnimationFrame(() => revealLine(line.id))
    setAnnouncement('')
    requestAnimationFrame(() => setAnnouncement(planStepAnnouncement(direction, lineName(line))))
    if ((await saveAmount(line.id, amount, draftOpen)) === null) setSteps((h) => returnStep(h, change, direction))
  }

  // The draft's history ends with the draft (applied, discarded, here or on
  // the other phone); a new draft starts with nothing to undo.
  // The review sheet closes with it too, so the next draft never opens on it.
  const planLoaded = lines !== null
  useEffect(() => {
    if (!planLoaded || draftOpen) return
    setDraftSteps(EMPTY_PLAN_DRAFT_HISTORY)
    setReviewOpen(false)
  }, [planLoaded, draftOpen])

  /** Open the household's draft: at once here, then on the other phone. */
  async function startDraft() {
    invalidateLoads()
    setDraft((prev) => prev ?? EMPTY_PLAN_DRAFT)
    try {
      await startPlanDraft()
    } catch (e) {
      toast.error(formatErrorMessage(e))
    }
    await load()
  }

  /** Apply the changes the review sheet shows; throws (writing nothing) if they moved. */
  async function applyDraft() {
    if (!lines || !draft) return
    const changes = planDraftChanges(lines, draft)
    // Numbers still saving are on screen (and in `changes`): let them land
    // first, so the server checks against what the sheet shows.
    await amountQueue.current
    // Applying changes no number on this screen: nothing here glows.
    for (const change of changes) markOwn(change.lineId)
    invalidateLoads()
    try {
      await applyPlanDraft(changes)
    } catch (e) {
      // The sheet says why; the table and sheet show the newest numbers.
      void load()
      throw e
    }
    setReviewOpen(false)
    setDraft(null)
    await load()
  }

  async function discardDraft() {
    // A number still saving would otherwise land after, and reopen the draft.
    await amountQueue.current
    for (const id of draft?.keys() ?? []) markOwn(id)
    invalidateLoads()
    await discardPlanDraft()
    setReviewOpen(false)
    setDraft(null)
    await load()
  }

  function revealLine(lineId: string) {
    const row = sectionRef.current?.querySelector(`[role="row"][data-flip-id="${CSS.escape(lineId)}"]`)
    if (!row) return
    const rect = row.getBoundingClientRect()
    const head = sectionRef.current?.querySelector('[role="table"] [role="rowgroup"]')
    // Below the pinned table header and the section header pinned under it.
    const top = (head ? head.getBoundingClientRect().bottom : 0) + SECTION_HEADER_PX
    const bottom = window.innerHeight - BOTTOM_CHROME_PX
    if (rect.top < top || rect.bottom > bottom) row.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }

  async function createHouseholdBucket(name: string, notes: string | null): Promise<string> {
    const invalid = validateBucketNameForList(buckets.map((b) => b.name), name)
    if (invalid) throw new Error(invalid)
    const { data, error } = await supabase
      .from('buckets')
      .insert({ family_id: familyId, owner_member_id: null, name, allocated_amount: 0, notes: notes?.trim() || null })
      .select('id')
      .single()
    if (error) throw new Error(humaniseBucketWriteError(error))
    onBucketsChanged()
    return data.id
  }

  async function addLine(values: AddLineValues) {
    const createdBucketId = values.newBucketName
      ? await createHouseholdBucket(values.newBucketName, values.notes)
      : null
    lastOwnAdd.current = Date.now()
    invalidateLoads()
    // In a draft, a new line joins the plan at $0 and its number goes in the
    // draft, so nothing reaches the plan's numbers before Apply.
    const inDraft = draftOpen
    let lineId: string
    try {
      lineId = await addPlanLine({
        section: values.section,
        unit: values.unit,
        value: inDraft ? 0n : values.value,
        name: values.name,
        bucketId: createdBucketId ?? values.bucketId,
        paidBy: values.paidBy,
        // A Buckets line keeps no note of its own: the note is the bucket's.
        notes: values.section === 'buckets' ? null : values.notes,
      })
    } catch (e) {
      // Don't leave behind an empty bucket the plan never got: a retry would
      // then fail as a duplicate name.
      if (createdBucketId) {
        await deleteBucket(createdBucketId).catch(() => {})
        onBucketsChanged()
      }
      throw e
    }
    if (inDraft && values.value !== 0n) {
      markOwn(lineId)
      try {
        await setPlanDraftAmount(lineId, values.unit, values.value)
      } catch (e) {
        toast.error(formatErrorMessage(e))
      }
    }
    // An existing bucket's note changes only once its line is on the plan.
    const picked = values.bucketId ? bucketsById.get(values.bucketId) : undefined
    if (picked && (values.notes?.trim() || null) !== (picked.notes?.trim() || null)) {
      try {
        await updateBucketNotes(picked.id, values.notes)
        onBucketsChanged()
      } catch (e) {
        toast.error(formatErrorMessage(e))
      }
    }
    setAddSection(null)
    await load()
  }

  async function saveDetails(line: PlanLine, values: LineDetailsValues) {
    markOwn(line.id)
    invalidateLoads()
    if (line.bucketId) {
      const bucket = bucketsById.get(line.bucketId)
      if (bucket && values.name !== bucket.name) await renameBucket(line.bucketId, values.name)
      if (bucket && (values.notes ?? null) !== (bucket.notes ?? null)) await updateBucketNotes(line.bucketId, values.notes)
      if (values.paidBy !== line.paidBy) {
        await updatePlanLineDetails(line.id, { name: null, paidBy: values.paidBy, notes: null })
      }
      onBucketsChanged()
    } else {
      await updatePlanLineDetails(line.id, values)
    }
    setOpenLineId(null)
    await load()
  }

  /**
   * Put a section's lines in a new order: shown at once, then saved. Saves run
   * one after another (quick Move up taps land in the order they were made),
   * and the plan reloads only once the last one is done, so the list never
   * steps back through an older order.
   */
  async function reorderSection(section: Section, lineIds: string[]) {
    invalidateLoads()
    setLines((prev) => (prev ? withSectionOrder(prev, section, lineIds) : prev))
    for (const id of lineIds) markOwn(id)
    reordersPending.current += 1
    const save = reorderQueue.current.then(() => reorderPlanLines(section, lineIds))
    reorderQueue.current = save.catch(() => {})
    try {
      await save
    } catch (e) {
      toast.error(formatErrorMessage(e))
    }
    reordersPending.current -= 1
    if (reordersPending.current === 0) void load()
  }

  function moveLine(line: PlanLine, direction: 'up' | 'down') {
    const ids = lines ? movedSectionIds(lines, line.id, direction) : null
    if (ids) void reorderSection(line.section, ids)
  }

  async function removeLine(line: PlanLine) {
    markOwn(line.id)
    invalidateLoads()
    await deletePlanLine(line.id)
    setOpenLineId(null)
    await load()
  }

  // Gift budgets (flagged households): adults edit them, lock or not. They load
  // on their own, so a plan that fails to load never hides them, and they stay
  // second in every branch below so the plan loading never remounts them.
  const giftBudgets =
    giftBudgetsEnabled ? (
      <GiftBudgetsSection
        familyId={familyId}
        memberId={memberId}
        accessToken={accessToken}
        buckets={buckets}
        bucketsReady={bucketsReady}
        // A shared adult with an empty plan sees nothing above them.
        flush={lines !== null && lines.length === 0 && !isAdmin}
        // The plan above has its final height: a scroll to a budget lands.
        settled={(lines !== null && linkReady) || loadError !== null}
        focusRequest={giftFocus}
        onBucketsInUse={onGiftBucketsChange}
      />
    ) : null

  if (loadError && lines === null) {
    return (
      <>
        <LoadErrorPanel title={PLAN_LOAD_ERROR_TITLE} message={loadError} onRetry={() => void load()} />
        {giftBudgets}
      </>
    )
  }
  if (lines === null || !linkReady) {
    return (
      <>
        <ListSkeleton label={PLAN_LOADING_ARIA_LABEL} rows={6} />
        {giftBudgets}
      </>
    )
  }

  const openLine = openLineId ? lines.find((l) => l.id === openLineId) ?? null : null
  const plannedBucketIds = new Set(lines.map((l) => l.bucketId).filter(Boolean))
  const bucketOptions = buckets
    .filter((b) => b.owner_member_id === null && !plannedBucketIds.has(b.id))
    .map((b) => ({ id: b.id, name: b.name, notes: b.notes ?? null }))

  return (
    <>
      <section ref={sectionRef} aria-label={PLAN_TAB_LABEL}>
        {lines.length === 0 && !isAdmin ? null : lines.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-2xl bg-zinc-950 px-6 py-12 text-center ring-1 ring-zinc-800">
            <p className="text-base text-zinc-300">{PLAN_EMPTY_BODY}</p>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => setAddSection('income')}
                className="w-full max-w-72 rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-black transition hover:bg-emerald-400"
              >
                {PLAN_ADD_INCOME_LABEL}
              </button>
            ) : null}
          </div>
        ) : (
          // The table and the edit pill's own spot under it: the pill floats over
          // the table while it runs past the screen, and parks in its spot at the
          // table's end (native sticky), never over the notes below.
          <div>
            <div onPointerDownCapture={sorted ? () => setPressing(true) : undefined}>
            <PlanTable
              lines={shownLines ?? viewLines ?? lines}
              sorted={sorted}
              totals={totals}
              columns={columns}
              compact={view.compact}
              locked={locked}
              linesLocked={isAdmin && view.locked}
              onLockedTap={showLockedHint}
              onToggleSum={sumOn ? toggleSum : null}
              summed={summed}
              canEdit={canEdit}
              canEditAmounts={canEditAmounts}
              draftBasis={draftBasis}
              flashIds={flashIds}
              editing={liveEditing}
              lineName={lineName}
              lineHasNote={(line) => Boolean(lineNotes(line)?.trim())}
              bucketBalance={bucketBalance}
              lineHasDetails={(line) => canEdit || Boolean(line.paidBy) || Boolean(lineNotes(line)?.trim())}
              masked={masked}
              onStartEdit={startEdit}
              onEditText={(text) => {
                const prev = editingRef.current
                if (prev) setEditing({ ...prev, text, invalid: false })
              }}
              onCommit={(via) => void commitEdit(via)}
              onCancel={cancelEdit}
              onOpenLine={(line) => setOpenLineId(line.id)}
              onReorder={(section, ids) => void reorderSection(section, ids)}
              onAdd={setAddSection}
              onOpenView={() => setViewOpen(true)}
              linkedColumn={linkedColumn}
              linkedRuleName={linkedRule ? autoOrganizeDisplayName(linkedRule) : null}
              onOpenLink={() => setLinkOpen(true)}
            />
            </div>
            <PlanEditBar
              // Kept in place while a cell is open, so nothing below moves.
              hidden={Boolean(liveEditing)}
              locked={view.locked}
              canUndo={canUndo}
              canRedo={canRedo}
              onToggleLock={() => changeView({ ...view, locked: !view.locked })}
              onUndo={() => void step('undo')}
              onRedo={() => void step('redo')}
              showLock={hasLock}
              sum={sum && sum.count > 0 ? { count: sum.count, total: formatCellCents(sum.cents, masked) } : null}
              onClearSum={() => setSummed(new Set())}
              draftCount={draftOpen ? changedIds.length : null}
              onDraft={() => (draftOpen ? setReviewOpen(true) : void startDraft())}
            />
          </div>
        )}

        {/* One household note under the plan: what the table can't hold. Shared
            members see it when there is one; admins can always add one, even with
            editing locked (the lock guards the numbers). */}
        {lines.length > 0 && (notes || isAdmin) ? (
          <section
            aria-label={PLAN_NOTES_TITLE}
            className="mt-4 rounded-2xl bg-zinc-950 px-4 py-3 ring-1 ring-zinc-800"
          >
            <div className="flex min-h-11 items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-zinc-200">{PLAN_NOTES_TITLE}</h3>
              {isAdmin && notes ? (
                <button
                  type="button"
                  onClick={() => setNotesOpen(true)}
                  className="-mr-2 rounded-lg px-2 py-2 text-sm font-medium text-emerald-400 transition hover:text-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
                >
                  {PLAN_NOTES_EDIT_LABEL}
                </button>
              ) : null}
            </div>
            {notes ? (
              <p className="whitespace-pre-wrap break-words pb-1 text-sm leading-relaxed text-zinc-300">{notes}</p>
            ) : (
              <button
                type="button"
                onClick={() => setNotesOpen(true)}
                className="mb-1 w-full rounded-lg py-2.5 text-sm font-semibold text-zinc-200 ring-1 ring-inset ring-zinc-700 transition hover:bg-zinc-800"
              >
                {PLAN_NOTES_ADD_LABEL}
              </button>
            )}
          </section>
        ) : null}

        {addSection ? (
          <PlanAddLineSheet
            key={addSection}
            section={addSection}
            bucketOptions={bucketOptions}
            onClose={() => setAddSection(null)}
            onAdd={addLine}
          />
        ) : null}

        {openLine ? (
          <PlanLineSheet
            key={openLine.id}
            line={openLine}
            displayName={lineName(openLine)}
            displayNotes={lineNotes(openLine)}
            canEdit={canEdit}
            // Largest first sets the order, so a line can't be moved by hand.
            canMoveUp={!sorted && movedSectionIds(lines, openLine.id, 'up') !== null}
            canMoveDown={!sorted && movedSectionIds(lines, openLine.id, 'down') !== null}
            onClose={() => setOpenLineId(null)}
            onSave={(values) => saveDetails(openLine, values)}
            onMove={(direction) => moveLine(openLine, direction)}
            onDelete={() => removeLine(openLine)}
          />
        ) : null}

        {notesOpen && isAdmin ? (
          <PlanNotesSheet
            notes={notes}
            onClose={() => setNotesOpen(false)}
            onSave={async (next) => {
              await setPlanNotes(next)
              setNotes(next)
              setNotesOpen(false)
            }}
          />
        ) : null}

        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>

        {lockedHint && locked ? (
          <TapHint
            key={lockedHint.key}
            anchor={lockedHint.anchor}
            text={PLAN_LOCKED_NOTICE}
            onDone={() => setLockedHint(null)}
          />
        ) : null}

        {reviewOpen && draftOpen && viewLines ? (
          <PlanDraftSheet
            unplanned={{ planUnits: basisTotals.unplannedUnits, draftUnits: totals.unplannedUnits }}
            rows={changedIds.flatMap((id): PlanDraftReviewRow[] => {
              const planLine = planLinesById.get(id)
              const draftLine = linesById.get(id)
              if (!planLine || !draftLine) return []
              return [
                {
                  id,
                  name: lineName(planLine),
                  planUnits: lineYearlyUnits(planLine, basisTotals.grossCents),
                  draftUnits: lineYearlyUnits(draftLine, totals.grossCents),
                },
              ]
            })}
            changeCount={changedIds.length}
            period={view.draftPeriod ?? linkedColumn ?? 'month'}
            masked={masked}
            onPeriodChange={(draftPeriod) => changeView({ ...view, draftPeriod })}
            onApply={applyDraft}
            onDiscard={discardDraft}
            onClose={() => setReviewOpen(false)}
          />
        ) : null}

        {viewOpen ? (
          <PlanViewSheet prefs={view} onChange={changeView} onClose={() => setViewOpen(false)} />
        ) : null}

        {linkOpen ? (
          <PlanLinkSheet
            canEdit={canEdit}
            linked={
              linkedRule
                ? {
                    id: linkedRule.id,
                    name: autoOrganizeDisplayName(linkedRule),
                    cadenceSummary: linkedRule.cadenceSummary,
                    bucketCount: linkedRun.count,
                  }
                : null
            }
            linkableRules={linkableRules}
            eachRunText={formatCellCents(linkedRun.cents, masked)}
            bucketCount={linkedRun.count}
            planBucketCount={planBucketCount}
            onOpenAutoBucket={() => {
              setLinkOpen(false)
              onOpenAutoBucket()
            }}
            onLink={changeLink}
            onClose={() => setLinkOpen(false)}
          />
        ) : null}
      </section>
      {giftBudgets}
    </>
  )
}
