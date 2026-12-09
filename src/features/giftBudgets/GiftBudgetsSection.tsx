import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePostgresChanges, type PostgresChangePayload } from '@/hooks/usePostgresChanges'
import { useHideAmounts } from '@/lib/HideAmountsProvider'
import { formatErrorMessage } from '@/lib/errorMessage'
import { toast } from '@/lib/toast'
import { LoadErrorPanel } from '@/components/ui/LoadErrorPanel'
import { ListSkeleton } from '@/components/ui/ListSkeleton'
import { COMPACT_NEUTRAL_BUTTON, COMPACT_PRIMARY_BUTTON } from '@/components/ui/buttonStyles'
import {
  budgetTotals,
  dollarsToCents,
  giftCostCents,
  GIFT_STATUSES,
  personTotals,
  readyToMoveCents,
  type GiftStatus,
  type PersonTotals,
} from '@/lib/giftBudgetMath'
import {
  addGiftBudget,
  addGiftItem,
  addGiftPerson,
  clearGiftBudgetItems,
  deleteGiftBudget,
  deleteGiftItem,
  deleteGiftPerson,
  fetchGiftBudgets,
  movedPersonIds,
  nextSortOrder,
  readOpenPeople,
  reorderGiftPeople,
  needsByBucket,
  updateGiftBudget,
  updateGiftItem,
  updateGiftPerson,
  writeOpenPeople,
  type BucketNeeds,
  type GiftBudget,
  type GiftItem,
  type GiftPerson,
} from '@/lib/giftBudgets'
import {
  GIFT_ADD_LABEL,
  GIFT_BUDGET_ADD_LABEL,
  GIFT_BUDGET_EDIT_LABEL,
  GIFT_BUDGET_LOAD_ERROR,
  GIFT_BUDGET_LOAD_ERROR_TITLE,
  GIFT_BUDGET_LOADING_ARIA_LABEL,
  GIFT_BUDGET_TOTAL_BUDGET_LABEL,
  GIFT_BUDGET_TOTAL_GIFTS_LABEL,
  GIFT_BUDGET_TOTAL_LEFT_LABEL,
  GIFT_BUDGETS_TITLE,
  GIFT_PERSON_ADD_LABEL,
  GIFT_STATUS_FILTER_LABEL,
  GIFT_STATUS_LABELS,
  giftBudgetBucketShort,
  giftBudgetMoveLabel,
  giftEditAria,
  giftNewTitle,
  giftPersonSummaryAria,
  giftStatusFilterAria,
  giftTagAria,
  PLAN_EMPTY_VALUE,
} from '@/lib/brand'
import type { Database } from '@/types/database'
import { GiftBudgetSheet, GiftItemSheet, GiftPersonSheet } from './GiftBudgetSheets'

type Bucket = Database['public']['Tables']['buckets']['Row']

/** A change made on this device within this window doesn't glow (like Plan). */
const OWN_CHANGE_WINDOW_MS = 4000
const FLASH_MS = 1600

/** Status chips: a label and a tint, never color alone. */
const STATUS_TINT: Record<GiftStatus, string> = {
  to_buy: 'bg-zinc-800 text-zinc-300',
  ordered: 'bg-amber-500/10 text-amber-200',
  bought: 'bg-sky-500/10 text-sky-200',
  wrapped: 'bg-emerald-500/10 text-emerald-300',
  return: 'bg-red-500/10 text-red-300',
}
const STATUS_RING: Record<GiftStatus, string> = {
  to_buy: 'ring-zinc-700',
  ordered: 'ring-amber-500/30',
  bought: 'ring-sky-500/30',
  wrapped: 'ring-emerald-500/30',
  return: 'ring-red-500/30',
}
/** A selected filter chip: the status tint with a full-strength ring. */
const STATUS_RING_SELECTED: Record<GiftStatus, string> = {
  to_buy: 'ring-zinc-400',
  ordered: 'ring-amber-400',
  bought: 'ring-sky-400',
  wrapped: 'ring-emerald-400',
  return: 'ring-red-400',
}

const CARD_CLASS = 'rounded-2xl bg-zinc-950 ring-1 ring-zinc-800'
const OUTLINE_BUTTON_CLASS =
  'w-full rounded-lg py-2.5 text-sm font-semibold text-zinc-200 ring-1 ring-inset ring-zinc-700 transition hover:bg-zinc-800'
const LINK_BUTTON_CLASS =
  '-mr-2 rounded-lg px-2 py-2 text-sm font-medium text-emerald-400 transition hover:text-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400'

type SheetState =
  | { kind: 'budget'; budgetId: string | null }
  | { kind: 'person'; budgetId: string; personId: string | null }
  | { kind: 'item'; personId: string; itemId: string | null }

interface Props {
  familyId: string
  memberId: string
  accessToken: string | null
  /** The household's buckets (a budget's bucket balance comes from here). */
  buckets: readonly Bucket[]
  /** False while the bucket list is still loading: budgets wait for it. */
  bucketsReady: boolean
  /** Nothing shows above (a shared adult's empty plan): no gap on top. */
  flush?: boolean
  /** Open the move sheet as a cover from this bucket, with this amount filled in. */
  onCoverFromBucket: (bucketId: string, amountCents: bigint) => void
}

/** Gift budgets under the plan's Notes (docs/GIFT_BUDGETS.md), for adults of a flagged household. */
export default function GiftBudgetsSection({
  familyId,
  memberId,
  accessToken,
  buckets,
  bucketsReady,
  flush = false,
  onCoverFromBucket,
}: Props) {
  const top = flush ? '' : 'mt-4'
  const { formatMoney, hidden, peeking } = useHideAmounts()
  const masked = hidden && !peeking
  const money = useCallback((cents: bigint) => formatMoney(Number(cents) / 100), [formatMoney])

  const [budgets, setBudgets] = useState<GiftBudget[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const [openPeople, setOpenPeople] = useState<Set<string>>(() => readOpenPeople(memberId))
  const [filters, setFilters] = useState<ReadonlyMap<string, GiftStatus>>(new Map())
  const [flashIds, setFlashIds] = useState<ReadonlyMap<string, number>>(new Map())

  const loadSeq = useRef(0)
  const hasLoaded = useRef(false)
  const ownChanges = useRef(new Map<string, number>())
  const lastOwnWrite = useRef(0)
  const pendingFlash = useRef(new Set<string>())
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flashTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const flashCount = useRef(0)
  // People reorders save one after another; reloads wait for the last one.
  const reorderQueue = useRef<Promise<unknown>>(Promise.resolve())
  const reordersPending = useRef(0)

  const flash = useCallback((id: string) => {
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

  // A load that finishes after a newer one started is dropped, so a slow read
  // never puts old values back over a fresher edit.
  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    try {
      const next = await fetchGiftBudgets()
      if (seq !== loadSeq.current) return
      setBudgets(next)
      for (const id of pendingFlash.current) flash(id)
      pendingFlash.current.clear()
      setLoadError(null)
      hasLoaded.current = true
    } catch (e) {
      if (seq !== loadSeq.current) return
      if (hasLoaded.current) toast.error(GIFT_BUDGET_LOAD_ERROR)
      else setLoadError(formatErrorMessage(e))
    }
  }, [flash])

  useEffect(() => {
    void load()
  }, [load])

  // A filter whose last gift changed status is dropped (not left to switch
  // itself back on later), and open rows of deleted people are forgotten.
  useEffect(() => {
    if (!budgets) return
    setFilters((prev) => {
      let next: Map<string, GiftStatus> | null = null
      for (const [budgetId, status] of prev) {
        const b = budgets.find((x) => x.id === budgetId)
        if (b?.people.some((p) => p.items.some((i) => i.status === status))) continue
        next ??= new Map(prev)
        next.delete(budgetId)
      }
      return next ?? prev
    })
    const ids = new Set(budgets.flatMap((b) => b.people.map((p) => p.id)))
    setOpenPeople((prev) => {
      if ([...prev].every((id) => ids.has(id))) return prev
      const next = new Set([...prev].filter((id) => ids.has(id)))
      writeOpenPeople(memberId, next)
      return next
    })
  }, [budgets, memberId])

  useEffect(() => {
    const timers = flashTimers.current
    return () => {
      if (reloadTimer.current) clearTimeout(reloadTimer.current)
      for (const t of timers.values()) clearTimeout(t)
    }
  }, [])

  function markOwn(...ids: string[]) {
    lastOwnWrite.current = Date.now()
    for (const id of ids) ownChanges.current.set(id, Date.now())
  }

  const onRealtime = useCallback(
    (payload: PostgresChangePayload) => {
      if (payload.eventType !== 'DELETE' && payload.table !== 'gift_budgets') {
        const id = (payload.new as { id?: string }).id
        const at = id ? ownChanges.current.get(id) : undefined
        const own = at !== undefined && Date.now() - at < OWN_CHANGE_WINDOW_MS
        // Rows this device just inserted have no id here yet: any insert right
        // after a local write is ours.
        const ownInsert = payload.eventType === 'INSERT' && Date.now() - lastOwnWrite.current < OWN_CHANGE_WINDOW_MS
        if (id && !own && !ownInsert) {
          pendingFlash.current.add(id)
          // A gift's row may be hidden in a collapsed person: their row glows too.
          const personId = (payload.new as { person_id?: string }).person_id
          if (personId) pendingFlash.current.add(personId)
        }
      }
      if (reloadTimer.current) clearTimeout(reloadTimer.current)
      reloadTimer.current = setTimeout(() => {
        if (reordersPending.current === 0) void load()
      }, 150)
    },
    [load],
  )

  const realtimeSpecs = useMemo(
    () => [
      { event: '*' as const, table: 'gift_budgets', filter: `family_id=eq.${familyId}` },
      { event: '*' as const, table: 'gift_budget_people', filter: `family_id=eq.${familyId}` },
      { event: '*' as const, table: 'gift_budget_items', filter: `family_id=eq.${familyId}` },
    ],
    [familyId],
  )
  usePostgresChanges(accessToken, `gift-budgets:${familyId}`, realtimeSpecs, onRealtime)

  const householdBuckets = useMemo(
    () => buckets.filter((b) => b.owner_member_id === null).map((b) => ({ id: b.id, name: b.name })),
    [buckets],
  )
  const bucketsById = useMemo(() => new Map(buckets.map((b) => [b.id, b])), [buckets])

  function togglePerson(personId: string) {
    setOpenPeople((prev) => {
      const next = new Set(prev)
      if (next.has(personId)) next.delete(personId)
      else next.add(personId)
      writeOpenPeople(memberId, next)
      return next
    })
  }

  function openPerson(personId: string) {
    setOpenPeople((prev) => {
      if (prev.has(personId)) return prev
      const next = new Set(prev).add(personId)
      writeOpenPeople(memberId, next)
      return next
    })
  }

  function toggleFilter(budgetId: string, status: GiftStatus) {
    setFilters((prev) => {
      const next = new Map(prev)
      if (next.get(budgetId) === status) next.delete(budgetId)
      else next.set(budgetId, status)
      return next
    })
  }

  /** Run a write, then reload; a failure shows as a toast unless the sheet shows it. */
  async function write(action: () => Promise<unknown>, ids: string[] = []) {
    markOwn(...ids)
    loadSeq.current += 1
    try {
      await action()
    } finally {
      await load()
    }
  }

  /**
   * Put a budget's people in a new order: shown at once, then saved after any
   * earlier reorder, so quick Move taps land in the order they were made and
   * the list never steps back through a half-saved order.
   */
  async function reorderPeople(budgetId: string, people: readonly GiftPerson[], ids: string[]) {
    markOwn(...ids)
    loadSeq.current += 1
    setBudgets(
      (prev) =>
        prev?.map((b) =>
          b.id !== budgetId
            ? b
            : { ...b, people: ids.map((id, index) => ({ ...b.people.find((p) => p.id === id)!, sortOrder: index })) },
        ) ?? prev,
    )
    reordersPending.current += 1
    const save = reorderQueue.current.then(() => reorderGiftPeople(people, ids))
    reorderQueue.current = save.catch(() => {})
    try {
      await save
    } catch (e) {
      toast.error(formatErrorMessage(e))
    }
    reordersPending.current -= 1
    if (reordersPending.current === 0) void load()
  }

  if (loadError !== null && budgets === null) {
    return (
      <LoadErrorPanel
        className={top}
        title={GIFT_BUDGET_LOAD_ERROR_TITLE}
        message={loadError}
        onRetry={() => void load()}
      />
    )
  }
  if (budgets === null || !bucketsReady) {
    return <ListSkeleton label={GIFT_BUDGET_LOADING_ARIA_LABEL} rows={2} className={top} />
  }

  const bucketNeeds = needsByBucket(budgets)

  // ---- what an open sheet is about ----
  const sheetBudget =
    sheet?.kind === 'budget' && sheet.budgetId ? budgets.find((b) => b.id === sheet.budgetId) ?? null : null
  const allPeople = budgets.flatMap((b) => b.people)
  const sheetPersonBudget = sheet?.kind === 'person' ? budgets.find((b) => b.id === sheet.budgetId) ?? null : null
  const sheetPerson =
    sheet?.kind === 'person' && sheet.personId ? sheetPersonBudget?.people.find((p) => p.id === sheet.personId) ?? null : null
  const itemPerson = sheet?.kind === 'item' ? allPeople.find((p) => p.id === sheet.personId) ?? null : null
  const itemBudget = itemPerson ? budgets.find((b) => b.id === itemPerson.budgetId) ?? null : null
  const sheetItem = sheet?.kind === 'item' && sheet.itemId ? itemPerson?.items.find((i) => i.id === sheet.itemId) ?? null : null
  // An open sheet whose row the other phone deleted closes.
  const sheetGone =
    (sheet?.kind === 'budget' && sheet.budgetId !== null && !sheetBudget) ||
    (sheet?.kind === 'person' && (!sheetPersonBudget || (sheet.personId !== null && !sheetPerson))) ||
    (sheet?.kind === 'item' && (!itemPerson || !itemBudget || (sheet.itemId !== null && !sheetItem)))

  return (
    <>
      {budgets.length === 0 ? (
        <section aria-label={GIFT_BUDGETS_TITLE} className={`${CARD_CLASS} ${top} px-4 py-3`}>
          <div className="flex min-h-11 items-center">
            <h3 className="text-sm font-semibold text-zinc-200">{GIFT_BUDGETS_TITLE}</h3>
          </div>
          <button
            type="button"
            onClick={() => setSheet({ kind: 'budget', budgetId: null })}
            className={OUTLINE_BUTTON_CLASS + ' mb-1'}
          >
            {GIFT_BUDGET_ADD_LABEL}
          </button>
        </section>
      ) : (
        <>
          {budgets.map((budget, index) => (
            <GiftBudgetCard
              key={budget.id}
              className={index === 0 ? top : 'mt-4'}
              budget={budget}
              bucket={budget.bucketId ? bucketsById.get(budget.bucketId) ?? null : null}
              bucketNeeds={budget.bucketId ? bucketNeeds.get(budget.bucketId) ?? null : null}
              money={money}
              openPeople={openPeople}
              filter={filters.get(budget.id) ?? null}
              flashIds={flashIds}
              onToggleFilter={(status) => toggleFilter(budget.id, status)}
              onTogglePerson={togglePerson}
              onEditBudget={() => setSheet({ kind: 'budget', budgetId: budget.id })}
              onAddPerson={() => setSheet({ kind: 'person', budgetId: budget.id, personId: null })}
              onEditPerson={(person) => setSheet({ kind: 'person', budgetId: budget.id, personId: person.id })}
              onAddItem={(person) => setSheet({ kind: 'item', personId: person.id, itemId: null })}
              onEditItem={(item) => setSheet({ kind: 'item', personId: item.personId, itemId: item.id })}
              onCover={onCoverFromBucket}
            />
          ))}
          <button
            type="button"
            onClick={() => setSheet({ kind: 'budget', budgetId: null })}
            className={OUTLINE_BUTTON_CLASS + ' mt-4'}
          >
            {GIFT_BUDGET_ADD_LABEL}
          </button>
        </>
      )}

      {sheet?.kind === 'budget' && !sheetGone ? (
        <GiftBudgetSheet
          key={sheet.budgetId ?? 'new'}
          budget={
            sheetBudget
              ? {
                  name: sheetBudget.name,
                  bucketId: sheetBudget.bucketId,
                  bucketName: sheetBudget.bucketId ? bucketsById.get(sheetBudget.bucketId)?.name ?? null : null,
                  taxMilli: sheetBudget.taxMilli,
                  giftCount: sheetBudget.people.reduce((n, p) => n + p.items.length, 0),
                }
              : null
          }
          bucketOptions={householdBuckets}
          onClose={() => setSheet(null)}
          onSave={async (fields) => {
            if (sheetBudget) {
              await write(() => updateGiftBudget(sheetBudget.id, fields), [sheetBudget.id])
            } else {
              await write(() => addGiftBudget(familyId, fields, nextSortOrder(budgets)))
            }
            setSheet(null)
          }}
          onStartOver={
            sheetBudget
              ? async () => {
                  await write(() => clearGiftBudgetItems(sheetBudget.people.map((p) => p.id)))
                  setSheet(null)
                }
              : undefined
          }
          onDelete={
            sheetBudget
              ? async () => {
                  await write(() => deleteGiftBudget(sheetBudget.id))
                  setSheet(null)
                }
              : undefined
          }
        />
      ) : null}

      {sheet?.kind === 'person' && sheetPersonBudget && !sheetGone ? (
        <GiftPersonSheet
          key={sheet.personId ?? 'new'}
          person={sheetPerson}
          masked={masked}
          canMoveUp={sheetPerson ? movedPersonIds(sheetPersonBudget.people, sheetPerson.id, 'up') !== null : false}
          canMoveDown={sheetPerson ? movedPersonIds(sheetPersonBudget.people, sheetPerson.id, 'down') !== null : false}
          onClose={() => setSheet(null)}
          onSave={async (fields) => {
            if (sheetPerson) {
              await write(() => updateGiftPerson(sheetPerson.id, fields), [sheetPerson.id])
            } else {
              let newId = ''
              await write(async () => {
                newId = await addGiftPerson(familyId, sheetPersonBudget.id, fields, nextSortOrder(sheetPersonBudget.people))
              })
              // A new person opens, ready for their first gift.
              if (newId) openPerson(newId)
            }
            setSheet(null)
          }}
          onMove={
            sheetPerson
              ? (direction) => {
                  const ids = movedPersonIds(sheetPersonBudget.people, sheetPerson.id, direction)
                  if (ids) void reorderPeople(sheetPersonBudget.id, sheetPersonBudget.people, ids)
                }
              : undefined
          }
          onDelete={
            sheetPerson
              ? async () => {
                  await write(() => deleteGiftPerson(sheetPerson.id))
                  setSheet(null)
                }
              : undefined
          }
        />
      ) : null}

      {sheet?.kind === 'item' && itemPerson && itemBudget && !sheetGone ? (
        <GiftItemSheet
          key={sheet.itemId ?? `new-${sheet.personId}`}
          item={sheetItem}
          personName={itemPerson.name}
          taxMilli={itemBudget.taxMilli}
          masked={masked}
          onClose={() => setSheet(null)}
          onSave={async (fields) => {
            if (sheetItem) {
              await write(() => updateGiftItem(sheetItem.id, fields), [sheetItem.id])
            } else {
              await write(() => addGiftItem(familyId, itemPerson.id, fields, nextSortOrder(itemPerson.items)))
            }
            setSheet(null)
          }}
          onDelete={
            sheetItem
              ? async () => {
                  await write(() => deleteGiftItem(sheetItem.id))
                  setSheet(null)
                }
              : undefined
          }
        />
      ) : null}
    </>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      className={'h-4 w-4 shrink-0 text-zinc-500 transition-transform motion-reduce:transition-none ' + (open ? 'rotate-90' : '')}
    >
      <path
        fillRule="evenodd"
        d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.168 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
        clipRule="evenodd"
      />
    </svg>
  )
}

function Flash({ count }: { count: number | undefined }) {
  return count ? (
    <span key={count} aria-hidden="true" className="plan-row-flash pointer-events-none absolute inset-0 bg-emerald-500/20" />
  ) : null
}

/** Names like "Brenda/Lonnie" may wrap after a slash rather than mid-word. */
function wrapAtSlashes(name: string): string {
  return name.replace(/\//g, '/\u200B')
}

/** "-$5" in red when below zero; the sign is always in the text too. */
function leftClass(cents: bigint): string {
  return cents < 0n ? 'text-red-300' : 'text-zinc-100'
}

/**
 * A person's row: name with gifts / budget under it, and what's left. A plain
 * header (not a button that would do nothing) when it can't be toggled.
 */
function PersonHeader({
  name,
  gifts,
  budget,
  left,
  leftCents,
  open,
  panelId,
  onToggle,
}: {
  name: string
  gifts: string
  budget: string
  left: string
  leftCents: bigint
  open: boolean
  panelId: string
  onToggle: (() => void) | null
}) {
  const label = giftPersonSummaryAria(name, gifts, budget, left)
  const body = (
    <>
      {onToggle ? <Chevron open={open} /> : null}
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-medium text-zinc-200">{wrapAtSlashes(name)}</span>
        <span className="block text-xs tabular-nums text-zinc-500">
          {gifts} / {budget}
        </span>
      </span>
      <span className={'shrink-0 text-right text-sm font-semibold tabular-nums ' + leftClass(leftCents)}>{left}</span>
    </>
  )
  if (!onToggle) {
    return (
      <div role="group" aria-label={label} className="relative flex min-h-12 items-center gap-2 px-4 py-2">
        {body}
      </div>
    )
  }
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      aria-label={label}
      onClick={onToggle}
      className="relative flex min-h-12 w-full items-center gap-2 px-4 py-2 text-left transition hover:bg-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400"
    >
      {body}
    </button>
  )
}

function GiftBudgetCard({
  className,
  budget,
  bucket,
  bucketNeeds,
  money,
  openPeople,
  filter,
  flashIds,
  onToggleFilter,
  onTogglePerson,
  onEditBudget,
  onAddPerson,
  onEditPerson,
  onAddItem,
  onEditItem,
  onCover,
}: {
  budget: GiftBudget
  className: string
  bucket: Bucket | null
  /** What every budget on this bucket needs, this one included. */
  bucketNeeds: BucketNeeds | null
  money: (cents: bigint) => string
  openPeople: ReadonlySet<string>
  filter: GiftStatus | null
  flashIds: ReadonlyMap<string, number>
  onToggleFilter: (status: GiftStatus) => void
  onTogglePerson: (personId: string) => void
  onEditBudget: () => void
  onAddPerson: () => void
  onEditPerson: (person: GiftPerson) => void
  onAddItem: (person: GiftPerson) => void
  onEditItem: (item: GiftItem) => void
  onCover: (bucketId: string, amountCents: bigint) => void
}) {
  const perPerson = new Map<string, PersonTotals>(
    budget.people.map((p) => [p.id, personTotals(p.budgetCents, p.items, budget.taxMilli)]),
  )
  const totals = budgetTotals([...perPerson.values()])
  // No budgets set on the bucket yet: nothing to compare it with.
  const ready =
    bucket && bucketNeeds && bucketNeeds.budgetCents > 0n
      ? readyToMoveCents(dollarsToCents(bucket.allocated_amount), bucketNeeds.stillToSpendCents)
      : null

  const statusCounts = new Map<GiftStatus, number>()
  for (const p of budget.people) for (const i of p.items) statusCounts.set(i.status, (statusCounts.get(i.status) ?? 0) + 1)
  // A filter whose last gift changed status shows everything again.
  const activeFilter = filter && statusCounts.has(filter) ? filter : null
  const shownPeople = activeFilter ? budget.people.filter((p) => p.items.some((i) => i.status === activeFilter)) : budget.people

  return (
    <section aria-label={budget.name} className={`${CARD_CLASS} ${className} overflow-clip`}>
      <div className="px-4 pt-3">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h3 className="min-w-0 break-words text-sm font-semibold text-zinc-200">{budget.name}</h3>
          <button
            type="button"
            onClick={onEditBudget}
            aria-label={giftEditAria(budget.name)}
            className={LINK_BUTTON_CLASS}
          >
            {GIFT_BUDGET_EDIT_LABEL}
          </button>
        </div>

        {budget.people.length > 0 ? (
          <dl className="grid grid-cols-3 gap-2 pb-3">
            <div>
              <dt className="text-xs text-zinc-500">{GIFT_BUDGET_TOTAL_BUDGET_LABEL}</dt>
              <dd className="text-base font-semibold tabular-nums text-zinc-100">{money(totals.budgetCents)}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">{GIFT_BUDGET_TOTAL_GIFTS_LABEL}</dt>
              <dd className="text-base font-semibold tabular-nums text-zinc-100">{money(totals.giftsCents)}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">{GIFT_BUDGET_TOTAL_LEFT_LABEL}</dt>
              <dd className={'text-base font-semibold tabular-nums ' + leftClass(totals.leftCents)}>
                {money(totals.leftCents)}
              </dd>
            </div>
          </dl>
        ) : null}

        {bucket ? (
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-zinc-800 py-2">
            <p className="min-w-0 text-sm text-zinc-300">
              <span className="break-words">{bucket.name}</span>{' '}
              <span className="tabular-nums text-zinc-100">{money(dollarsToCents(bucket.allocated_amount))}</span>
            </p>
            {ready !== null && ready > 0n ? (
              <button type="button" onClick={() => onCover(bucket.id, ready)} className={COMPACT_PRIMARY_BUTTON}>
                {giftBudgetMoveLabel(money(ready))}
              </button>
            ) : ready !== null && ready < 0n ? (
              <span className="text-sm font-medium tabular-nums text-amber-300">{giftBudgetBucketShort(money(-ready))}</span>
            ) : null}
          </div>
        ) : null}

        {statusCounts.size > 0 ? (
          <div role="group" aria-label={GIFT_STATUS_FILTER_LABEL} className="flex flex-wrap gap-2 border-t border-zinc-800 py-3">
            {GIFT_STATUSES.filter((s) => statusCounts.has(s)).map((status) => {
              const selected = activeFilter === status
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={selected}
                  aria-label={giftStatusFilterAria(GIFT_STATUS_LABELS[status], statusCounts.get(status) ?? 0)}
                  onClick={() => onToggleFilter(status)}
                  className={
                    'min-h-8 rounded-full px-3 text-xs font-semibold ring-1 ring-inset transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ' +
                    (selected
                      ? `${STATUS_TINT[status]} ${STATUS_RING_SELECTED[status]}`
                      : 'text-zinc-300 ring-zinc-700 hover:bg-zinc-800')
                  }
                >
                  {GIFT_STATUS_LABELS[status]} <span className="tabular-nums opacity-80">{statusCounts.get(status)}</span>
                </button>
              )
            })}
          </div>
        ) : null}
      </div>

      {shownPeople.length > 0 ? (
        <ul className="border-t border-zinc-800">
          {shownPeople.map((person) => {
            const t = perPerson.get(person.id)!
            // A filter opens everyone it shows; otherwise each row remembers.
            const open = activeFilter !== null || openPeople.has(person.id)
            const items = activeFilter ? person.items.filter((i) => i.status === activeFilter) : person.items
            const panelId = `gift-person-${person.id}`
            return (
              <li key={person.id} className="relative border-b border-zinc-800 last:border-b-0">
                <Flash count={flashIds.get(person.id)} />
                <PersonHeader
                  name={person.name}
                  gifts={money(t.giftsCents)}
                  budget={money(t.budgetCents)}
                  left={money(t.leftCents)}
                  leftCents={t.leftCents}
                  open={open}
                  panelId={panelId}
                  // While a filter is on, everyone it shows is open.
                  onToggle={activeFilter ? null : () => onTogglePerson(person.id)}
                />
                {open ? (
                  <div id={panelId} className="pb-3">
                    {items.length > 0 ? (
                      <ul>
                        {items.map((item) => (
                          <li key={item.id} className="relative">
                            <Flash count={flashIds.get(item.id)} />
                            <button
                              type="button"
                              onClick={() => onEditItem(item)}
                              className="relative flex min-h-11 w-full items-center gap-3 py-1.5 pl-4 pr-4 text-left transition hover:bg-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400"
                            >
                              <span
                                aria-label={item.tag ? giftTagAria(item.tag) : undefined}
                                className={
                                  'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md px-1 text-xs font-semibold tabular-nums ' +
                                  (item.tag ? 'bg-zinc-800 text-zinc-100 ring-1 ring-inset ring-zinc-700' : '')
                                }
                              >
                                {item.tag ?? ''}
                              </span>
                              <span className="min-w-0 flex-1 break-words text-sm text-zinc-200">{wrapAtSlashes(item.name)}</span>
                              <span
                                className={
                                  'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ' +
                                  `${STATUS_TINT[item.status]} ${STATUS_RING[item.status]}`
                                }
                              >
                                {GIFT_STATUS_LABELS[item.status]}
                              </span>
                              <span className="min-w-16 shrink-0 text-right text-sm tabular-nums text-zinc-300">
                                {item.priceCents === null
                                  ? PLAN_EMPTY_VALUE
                                  : money(giftCostCents(item.priceCents, item.addTax, budget.taxMilli))}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {activeFilter ? null : (
                      <div className="flex gap-2 px-4 pt-2">
                        <button
                          type="button"
                          onClick={() => onAddItem(person)}
                          aria-label={giftNewTitle(person.name)}
                          className={COMPACT_PRIMARY_BUTTON}
                        >
                          {GIFT_ADD_LABEL}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditPerson(person)}
                          aria-label={giftEditAria(person.name)}
                          className={COMPACT_NEUTRAL_BUTTON}
                        >
                          {GIFT_BUDGET_EDIT_LABEL}
                        </button>
                      </div>
                    )}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}

      {activeFilter ? null : (
        <div className="px-4 pb-3 pt-3">
          <button type="button" onClick={onAddPerson} className={OUTLINE_BUTTON_CLASS}>
            {GIFT_PERSON_ADD_LABEL}
          </button>
        </div>
      )}
    </section>
  )
}
