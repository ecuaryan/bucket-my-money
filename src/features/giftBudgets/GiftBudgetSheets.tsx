import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Sheet } from '@/components/ui/Sheet'
import { SheetHeader } from '@/components/ui/SheetHeader'
import { FieldLabel } from '@/components/ui/FieldLabel'
import SwitchToggle from '@/components/ui/SwitchToggle'
import { ConfirmSheet } from '@/components/ui/ConfirmSheet'
import { FIELD, amountFieldClass } from '@/components/ui/fieldStyles'
import { SHEET_PRIMARY_BUTTON } from '@/components/ui/buttonStyles'
import { ChoiceChips } from '@/features/plan/PlanSheets'
import { sanitizeAmountInput } from '@/lib/amountInput'
import { centsToInput, parseCents } from '@/lib/planMath'
import {
  DEFAULT_GIFT_STATUS,
  GIFT_STATUSES,
  parseTaxPercent,
  taxMilliToText,
  type GiftStatus,
} from '@/lib/giftBudgetMath'
import type { GiftBudgetFields, GiftItem, GiftItemFields, GiftPerson, GiftPersonFields } from '@/lib/giftBudgets'
import {
  GIFT_ADD_LABEL,
  GIFT_BUDGET_BUCKET_LABEL,
  GIFT_BUDGET_DELETE_BODY,
  GIFT_BUDGET_DELETE_LABEL,
  GIFT_BUDGET_EDIT_TITLE,
  GIFT_BUDGET_INVALID_AMOUNT,
  GIFT_BUDGET_INVALID_TAX,
  GIFT_BUDGET_NAME_LABEL,
  GIFT_BUDGET_NEW_TITLE,
  GIFT_BUDGET_NO_BUCKET_OPTION,
  GIFT_BUDGET_START_OVER_BODY,
  GIFT_BUDGET_START_OVER_LABEL,
  GIFT_BUDGET_TAX_LABEL,
  GIFT_DELETE_LABEL,
  GIFT_EDIT_TITLE,
  GIFT_NAME_LABEL,
  GIFT_NEW_TITLE,
  GIFT_PERSON_BUDGET_LABEL,
  GIFT_PERSON_DELETE_LABEL,
  GIFT_PERSON_EDIT_TITLE,
  GIFT_PERSON_NAME_LABEL,
  GIFT_PERSON_NEW_TITLE,
  GIFT_PRICE_LABEL,
  GIFT_STATUS_LABEL,
  GIFT_STATUS_LABELS,
  GIFT_TAG_LABEL,
  PLAN_ADD_LABEL,
  PLAN_DELETE_CONFIRM,
  PLAN_DELETING_LABEL,
  PLAN_MOVE_DOWN_LABEL,
  PLAN_MOVE_UP_LABEL,
  PLAN_SAVE_LABEL,
  PLAN_SAVING_LABEL,
  giftAddTaxLabel,
  giftBudgetDeleteTitle,
  giftBudgetStartOverTitle,
  giftPersonDeleteBody,
  giftPersonDeleteTitle,
} from '@/lib/brand'

const PRIMARY_CLASS = `w-full ${SHEET_PRIMARY_BUTTON}`
const OUTLINE_CLASS =
  'w-full rounded-lg py-2.5 text-sm font-semibold text-zinc-200 ring-1 ring-inset ring-zinc-700 transition hover:bg-zinc-800 disabled:opacity-40'
const DANGER_CLASS =
  'w-full rounded-lg py-2.5 text-sm font-semibold text-red-300 ring-1 ring-inset ring-red-500/40 transition hover:bg-red-500/10 disabled:opacity-50'
const ERROR_CLASS =
  'rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-200 ring-1 ring-inset ring-red-500/30'

const STATUS_CHOICES: readonly { value: GiftStatus; label: string }[] = GIFT_STATUSES.map((status) => ({
  value: status,
  label: GIFT_STATUS_LABELS[status],
}))

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** Save/Add state shared by every sheet here: errors show in the sheet. */
function useSubmit() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(action: () => Promise<void>) {
    setSaving(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(errorText(e))
      setSaving(false)
    }
  }
  return { saving, error, run }
}

/** A confirm for a delete (or Start over) whose error shows in it. */
function useConfirm() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setOpen(false)
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }
  return { open, setOpen, busy, error, run }
}

/** "$" money field: digits and two decimals only (sanitizeAmountInput). */
function MoneyField({
  label,
  value,
  onChange,
  invalid,
  optional = false,
  autoFocus = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  invalid: boolean
  optional?: boolean
  autoFocus?: boolean
}) {
  const id = useId()
  return (
    <label className="block" htmlFor={id}>
      <FieldLabel optional={optional}>{label}</FieldLabel>
      <span className="relative block">
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-zinc-500">
          $
        </span>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(sanitizeAmountInput(e.target.value))}
          aria-invalid={invalid}
          className={amountFieldClass(invalid)}
        />
      </span>
      {invalid ? <span className="mt-1 block text-xs text-red-300">{GIFT_BUDGET_INVALID_AMOUNT}</span> : null}
    </label>
  )
}

/** Cents for typed money text: null when blank, undefined when invalid. */
function moneyValue(text: string): bigint | null | undefined {
  if (!text.trim()) return null
  return parseCents(text) ?? undefined
}

function SheetForm({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      {children}
    </form>
  )
}

export interface GiftBucketOption {
  id: string
  name: string
}

/** New gift budget, or edit one (with Start over and Delete). */
export function GiftBudgetSheet({
  budget,
  bucketOptions,
  onClose,
  onSave,
  onStartOver,
  onDelete,
}: {
  /** Null for a new one. */
  budget: { name: string; bucketId: string | null; taxMilli: bigint; giftCount: number } | null
  bucketOptions: readonly GiftBucketOption[]
  onClose: () => void
  onSave: (fields: GiftBudgetFields) => Promise<void>
  onStartOver?: () => Promise<void>
  onDelete?: () => Promise<void>
}) {
  const initialTax = budget && budget.taxMilli > 0n ? taxMilliToText(budget.taxMilli) : ''
  // A bucket that's no longer a household bucket can't stay picked.
  const initialBucketId =
    budget?.bucketId && bucketOptions.some((b) => b.id === budget.bucketId) ? budget.bucketId : ''
  const [name, setName] = useState(budget?.name ?? '')
  const [bucketId, setBucketId] = useState(initialBucketId)
  const [taxText, setTaxText] = useState(initialTax)
  const submit = useSubmit()
  const startOver = useConfirm()
  const remove = useConfirm()

  const taxMilli = parseTaxPercent(taxText)
  const canSave = name.trim().length > 0 && taxMilli !== null && !submit.saving
  const edited = name !== (budget?.name ?? '') || bucketId !== initialBucketId || taxText !== initialTax
  const title = budget ? GIFT_BUDGET_EDIT_TITLE : GIFT_BUDGET_NEW_TITLE

  return (
    <>
      <Sheet open onClose={submit.saving ? () => {} : onClose} aria-label={title} closeOnBackdropClick={!edited}>
        <SheetHeader title={title} onClose={onClose} disabled={submit.saving} />
        <SheetForm
          onSubmit={() => {
            if (!canSave || taxMilli === null) return
            void submit.run(() => onSave({ name: name.trim(), bucketId: bucketId || null, taxMilli }))
          }}
        >
          <label className="block">
            <FieldLabel>{GIFT_BUDGET_NAME_LABEL}</FieldLabel>
            <input
              type="text"
              autoFocus={!budget}
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={FIELD}
            />
          </label>
          <label className="block">
            <FieldLabel>{GIFT_BUDGET_BUCKET_LABEL}</FieldLabel>
            <select value={bucketId} onChange={(e) => setBucketId(e.target.value)} className={FIELD}>
              <option value="">{GIFT_BUDGET_NO_BUCKET_OPTION}</option>
              {bucketOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <FieldLabel optional>{GIFT_BUDGET_TAX_LABEL}</FieldLabel>
            <span className="relative block">
              <input
                type="text"
                inputMode="decimal"
                value={taxText}
                onChange={(e) => setTaxText(e.target.value.replace(/[^\d.]/g, ''))}
                aria-invalid={taxMilli === null}
                className={FIELD + ' pr-8 tabular-nums'}
              />
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-zinc-500">
                %
              </span>
            </span>
            {taxMilli === null ? <span className="mt-1 block text-xs text-red-300">{GIFT_BUDGET_INVALID_TAX}</span> : null}
          </label>
          {submit.error ? (
            <p role="alert" className={ERROR_CLASS}>
              {submit.error}
            </p>
          ) : null}
          <button type="submit" disabled={!canSave} className={PRIMARY_CLASS}>
            {submit.saving ? PLAN_SAVING_LABEL : budget ? PLAN_SAVE_LABEL : PLAN_ADD_LABEL}
          </button>
          {budget && onStartOver && budget.giftCount > 0 ? (
            <button type="button" onClick={() => startOver.setOpen(true)} disabled={submit.saving} className={OUTLINE_CLASS}>
              {GIFT_BUDGET_START_OVER_LABEL}
            </button>
          ) : null}
          {budget && onDelete ? (
            <button type="button" onClick={() => remove.setOpen(true)} disabled={submit.saving} className={DANGER_CLASS}>
              {GIFT_BUDGET_DELETE_LABEL}
            </button>
          ) : null}
        </SheetForm>
      </Sheet>
      {budget && onStartOver ? (
        <ConfirmSheet
          open={startOver.open}
          title={giftBudgetStartOverTitle(budget.name)}
          body={GIFT_BUDGET_START_OVER_BODY}
          confirmLabel={GIFT_BUDGET_START_OVER_LABEL}
          busyLabel={PLAN_SAVING_LABEL}
          busy={startOver.busy}
          error={startOver.error}
          onConfirm={() => void startOver.run(onStartOver)}
          onClose={() => startOver.setOpen(false)}
        />
      ) : null}
      {budget && onDelete ? (
        <ConfirmSheet
          open={remove.open}
          title={giftBudgetDeleteTitle(budget.name)}
          body={GIFT_BUDGET_DELETE_BODY}
          confirmLabel={PLAN_DELETE_CONFIRM}
          busyLabel={PLAN_DELETING_LABEL}
          busy={remove.busy}
          error={remove.error}
          onConfirm={() => void remove.run(onDelete)}
          onClose={() => remove.setOpen(false)}
        />
      ) : null}
    </>
  )
}

/** Add a person, or edit one (Move up / Move down, Delete). */
export function GiftPersonSheet({
  person,
  canMoveUp = false,
  canMoveDown = false,
  onClose,
  onSave,
  onMove,
  onDelete,
}: {
  /** Null to add one. */
  person: GiftPerson | null
  canMoveUp?: boolean
  canMoveDown?: boolean
  onClose: () => void
  onSave: (fields: GiftPersonFields) => Promise<void>
  onMove?: (direction: 'up' | 'down') => void
  onDelete?: () => Promise<void>
}) {
  const initialBudget = person ? centsToInput(person.budgetCents) : ''
  const [name, setName] = useState(person?.name ?? '')
  const [budgetText, setBudgetText] = useState(initialBudget)
  const submit = useSubmit()
  const remove = useConfirm()
  // A Move button that just reached the end turns off; keep keyboard focus in
  // the sheet by moving it to the other one (like the plan's line sheet).
  const moveUpRef = useRef<HTMLButtonElement>(null)
  const moveDownRef = useRef<HTMLButtonElement>(null)
  const lastMove = useRef<'up' | 'down' | null>(null)
  useEffect(() => {
    if (lastMove.current === 'up' && !canMoveUp) moveDownRef.current?.focus()
    if (lastMove.current === 'down' && !canMoveDown) moveUpRef.current?.focus()
    lastMove.current = null
  }, [canMoveUp, canMoveDown])

  const budget = moneyValue(budgetText)
  const canSave = name.trim().length > 0 && budget !== undefined && !submit.saving
  const edited = name !== (person?.name ?? '') || budgetText !== initialBudget
  const title = person ? GIFT_PERSON_EDIT_TITLE : GIFT_PERSON_NEW_TITLE

  return (
    <>
      <Sheet open onClose={submit.saving ? () => {} : onClose} aria-label={title} closeOnBackdropClick={!edited}>
        <SheetHeader title={title} onClose={onClose} disabled={submit.saving} />
        <SheetForm
          onSubmit={() => {
            if (!canSave || budget === undefined) return
            void submit.run(() => onSave({ name: name.trim(), budgetCents: budget ?? 0n }))
          }}
        >
          <label className="block">
            <FieldLabel>{GIFT_PERSON_NAME_LABEL}</FieldLabel>
            <input
              type="text"
              autoFocus={!person}
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={FIELD}
            />
          </label>
          <MoneyField
            label={GIFT_PERSON_BUDGET_LABEL}
            value={budgetText}
            onChange={setBudgetText}
            invalid={budget === undefined}
          />
          {submit.error ? (
            <p role="alert" className={ERROR_CLASS}>
              {submit.error}
            </p>
          ) : null}
          <button type="submit" disabled={!canSave} className={PRIMARY_CLASS}>
            {submit.saving ? PLAN_SAVING_LABEL : person ? PLAN_SAVE_LABEL : PLAN_ADD_LABEL}
          </button>
          {person && onMove && (canMoveUp || canMoveDown) ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                ref={moveUpRef}
                type="button"
                onClick={() => {
                  lastMove.current = 'up'
                  onMove('up')
                }}
                disabled={submit.saving || !canMoveUp}
                className={OUTLINE_CLASS}
              >
                {PLAN_MOVE_UP_LABEL}
              </button>
              <button
                ref={moveDownRef}
                type="button"
                onClick={() => {
                  lastMove.current = 'down'
                  onMove('down')
                }}
                disabled={submit.saving || !canMoveDown}
                className={OUTLINE_CLASS}
              >
                {PLAN_MOVE_DOWN_LABEL}
              </button>
            </div>
          ) : null}
          {person && onDelete ? (
            <button type="button" onClick={() => remove.setOpen(true)} disabled={submit.saving} className={DANGER_CLASS}>
              {GIFT_PERSON_DELETE_LABEL}
            </button>
          ) : null}
        </SheetForm>
      </Sheet>
      {person && onDelete ? (
        <ConfirmSheet
          open={remove.open}
          title={giftPersonDeleteTitle(person.name)}
          body={giftPersonDeleteBody(person.items.length)}
          confirmLabel={PLAN_DELETE_CONFIRM}
          busyLabel={PLAN_DELETING_LABEL}
          busy={remove.busy}
          error={remove.error}
          onConfirm={() => void remove.run(onDelete)}
          onClose={() => remove.setOpen(false)}
        />
      ) : null}
    </>
  )
}

/** Add a gift for one person, or edit one (Delete without a confirm: it's one row). */
export function GiftItemSheet({
  item,
  personName,
  taxMilli,
  onClose,
  onSave,
  onDelete,
}: {
  /** Null to add one. */
  item: GiftItem | null
  personName: string
  taxMilli: bigint
  onClose: () => void
  onSave: (fields: GiftItemFields) => Promise<void>
  onDelete?: () => Promise<void>
}) {
  const initialPrice = item?.priceCents != null ? centsToInput(item.priceCents) : ''
  const [name, setName] = useState(item?.name ?? '')
  const [tag, setTag] = useState(item?.tag ?? '')
  const [priceText, setPriceText] = useState(initialPrice)
  const [addTax, setAddTax] = useState(item?.addTax ?? true)
  const [status, setStatus] = useState<GiftStatus>(item?.status ?? DEFAULT_GIFT_STATUS)
  const submit = useSubmit()
  const [deleting, setDeleting] = useState(false)

  const price = moneyValue(priceText)
  const canSave = name.trim().length > 0 && price !== undefined && !submit.saving && !deleting
  const edited =
    name !== (item?.name ?? '') ||
    tag !== (item?.tag ?? '') ||
    priceText !== initialPrice ||
    addTax !== (item?.addTax ?? true) ||
    status !== (item?.status ?? DEFAULT_GIFT_STATUS)
  const title = item ? GIFT_EDIT_TITLE : GIFT_NEW_TITLE

  return (
    <Sheet
      open
      onClose={submit.saving || deleting ? () => {} : onClose}
      aria-label={`${title}, ${personName}`}
      closeOnBackdropClick={!edited}
    >
      <SheetHeader title={title} onClose={onClose} disabled={submit.saving || deleting} />
      <SheetForm
        onSubmit={() => {
          if (!canSave || price === undefined) return
          void submit.run(() => onSave({ name: name.trim(), tag: tag.trim() || null, priceCents: price, addTax, status }))
        }}
      >
        <div className="flex gap-3">
          <label className="block min-w-0 flex-1">
            <FieldLabel>{GIFT_NAME_LABEL}</FieldLabel>
            <input
              type="text"
              autoFocus={!item}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={FIELD}
            />
          </label>
          <label className="block w-20 shrink-0">
            <FieldLabel>{GIFT_TAG_LABEL}</FieldLabel>
            <input
              type="text"
              maxLength={8}
              autoCapitalize="characters"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              className={FIELD + ' text-center tabular-nums'}
            />
          </label>
        </div>
        <MoneyField label={GIFT_PRICE_LABEL} value={priceText} onChange={setPriceText} invalid={price === undefined} optional />
        {taxMilli > 0n ? (
          <div className="flex min-h-11 items-center justify-between gap-3">
            <span className="text-sm text-zinc-200">{giftAddTaxLabel(taxMilliToText(taxMilli))}</span>
            <SwitchToggle checked={addTax} onChange={setAddTax} label={giftAddTaxLabel(taxMilliToText(taxMilli))} />
          </div>
        ) : null}
        <ChoiceChips label={GIFT_STATUS_LABEL} choices={STATUS_CHOICES} value={status} onChange={setStatus} />
        {submit.error ? (
          <p role="alert" className={ERROR_CLASS}>
            {submit.error}
          </p>
        ) : null}
        <button type="submit" disabled={!canSave} className={PRIMARY_CLASS}>
          {submit.saving ? PLAN_SAVING_LABEL : item ? PLAN_SAVE_LABEL : GIFT_ADD_LABEL}
        </button>
        {item && onDelete ? (
          <button
            type="button"
            disabled={submit.saving || deleting}
            onClick={() => {
              setDeleting(true)
              void submit.run(onDelete).finally(() => setDeleting(false))
            }}
            className={DANGER_CLASS}
          >
            {deleting ? PLAN_DELETING_LABEL : GIFT_DELETE_LABEL}
          </button>
        ) : null}
      </SheetForm>
    </Sheet>
  )
}
