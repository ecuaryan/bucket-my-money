/**
 * Gift budgets data layer (docs/GIFT_BUDGETS.md). Adults of the family read and
 * write the three tables directly under RLS (migration 130); children can't.
 * Amounts cross into the app as BigInt cents here and stay integers until shown.
 */

import { supabase } from '@/lib/supabase'
import { formatErrorMessage } from '@/lib/errorMessage'
import {
  isGiftStatus,
  DEFAULT_GIFT_STATUS,
  budgetTotals,
  personTotals,
  taxMilliFromPercent,
  taxMilliToPercent,
  type GiftStatus,
} from '@/lib/giftBudgetMath'

export interface GiftItem {
  id: string
  personId: string
  name: string
  tag: string | null
  priceCents: bigint | null
  addTax: boolean
  status: GiftStatus
  sortOrder: number
}

export interface GiftPerson {
  id: string
  budgetId: string
  name: string
  budgetCents: bigint
  sortOrder: number
  items: GiftItem[]
}

export interface GiftBudget {
  id: string
  name: string
  bucketId: string | null
  /** Thousandths of a percent (6% = 6000n). */
  taxMilli: bigint
  sortOrder: number
  people: GiftPerson[]
}

type Ordered = { sort_order: number; created_at: string }
function byOrder(a: Ordered, b: Ordered): number {
  return a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)
}

function throwOn(error: unknown): void {
  if (error) throw new Error(formatErrorMessage(error))
}

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>

/**
 * Every row of a read, page by page: the API returns at most `max_rows` (1,000)
 * rows a request and a household may have up to 10,000 gifts. The first page
 * asks for the total, so a household under the cap still takes one request.
 */
async function readAll<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error, count } = await page(rows.length, rows.length + READ_PAGE_ROWS - 1)
    throwOn(error)
    rows.push(...(data ?? []))
    if (!data?.length || count === null || rows.length >= count) return rows
  }
}

const READ_PAGE_ROWS = 1000

/** The buckets the household's gift budgets use, each once (the Gift list shortcut). */
export async function fetchGiftBudgetBucketIds(): Promise<string[]> {
  const { data, error } = await supabase.from('gift_budgets').select('bucket_id').not('bucket_id', 'is', null)
  throwOn(error)
  return [...new Set((data ?? []).map((r) => r.bucket_id).filter((id): id is string => id !== null))]
}

/** Every gift budget the household has, people and gifts in their saved order. */
export async function fetchGiftBudgets(): Promise<GiftBudget[]> {
  // Ordered by id so the pages never overlap or skip a row.
  const [budgetRows, peopleRows, itemRows] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from('gift_budgets')
        .select('id, name, bucket_id, sales_tax_percent, sort_order, created_at', { count: 'exact' })
        .order('id')
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from('gift_budget_people')
        .select('id, budget_id, name, budget_cents, sort_order, created_at', { count: 'exact' })
        .order('id')
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from('gift_budget_items')
        .select('id, person_id, name, tag, price_cents, add_tax, status, sort_order, created_at', { count: 'exact' })
        .order('id')
        .range(from, to),
    ),
  ])

  const itemsByPerson = new Map<string, GiftItem[]>()
  for (const row of [...itemRows].sort(byOrder)) {
    const list = itemsByPerson.get(row.person_id) ?? []
    list.push({
      id: row.id,
      personId: row.person_id,
      name: row.name,
      tag: row.tag,
      priceCents: row.price_cents === null ? null : BigInt(row.price_cents),
      addTax: row.add_tax,
      status: isGiftStatus(row.status) ? row.status : DEFAULT_GIFT_STATUS,
      sortOrder: row.sort_order,
    })
    itemsByPerson.set(row.person_id, list)
  }

  const peopleByBudget = new Map<string, GiftPerson[]>()
  for (const row of [...peopleRows].sort(byOrder)) {
    const list = peopleByBudget.get(row.budget_id) ?? []
    list.push({
      id: row.id,
      budgetId: row.budget_id,
      name: row.name,
      budgetCents: BigInt(row.budget_cents),
      sortOrder: row.sort_order,
      items: itemsByPerson.get(row.id) ?? [],
    })
    peopleByBudget.set(row.budget_id, list)
  }

  return [...budgetRows].sort(byOrder).map((row) => ({
    id: row.id,
    name: row.name,
    bucketId: row.bucket_id,
    taxMilli: taxMilliFromPercent(row.sales_tax_percent),
    sortOrder: row.sort_order,
    people: peopleByBudget.get(row.id) ?? [],
  }))
}

export interface BucketNeeds {
  /** What every budget on the bucket still needs. */
  stillToSpendCents: bigint
  /** The people's budgets on every budget on the bucket. */
  budgetCents: bigint
}

/**
 * What the budgets on each bucket need. Budgets can share a bucket, and none
 * may offer to Unbucket money another one still needs.
 */
export function needsByBucket(budgets: readonly GiftBudget[]): Map<string, BucketNeeds> {
  const byBucket = new Map<string, BucketNeeds>()
  for (const b of budgets) {
    if (!b.bucketId) continue
    const totals = budgetTotals(b.people.map((p) => personTotals(p.budgetCents, p.items, b.taxMilli)))
    const prev = byBucket.get(b.bucketId) ?? { stillToSpendCents: 0n, budgetCents: 0n }
    byBucket.set(b.bucketId, {
      stillToSpendCents: prev.stillToSpendCents + totals.stillToSpendCents,
      budgetCents: prev.budgetCents + totals.budgetCents,
    })
  }
  return byBucket
}

/** One past the highest sort order, so a new row lands at the end. */
export function nextSortOrder(rows: readonly { sortOrder: number }[]): number {
  return rows.reduce((max, r) => Math.max(max, r.sortOrder + 1), 0)
}

export interface GiftBudgetFields {
  name: string
  bucketId: string | null
  taxMilli: bigint
}

export async function addGiftBudget(
  familyId: string,
  fields: GiftBudgetFields,
  sortOrder: number,
): Promise<string> {
  const { data, error } = await supabase
    .from('gift_budgets')
    .insert({
      family_id: familyId,
      name: fields.name.trim(),
      bucket_id: fields.bucketId,
      sales_tax_percent: taxMilliToPercent(fields.taxMilli),
      sort_order: sortOrder,
    })
    .select('id')
    .single()
  throwOn(error)
  return data!.id
}

export async function updateGiftBudget(id: string, fields: GiftBudgetFields): Promise<void> {
  const { error } = await supabase
    .from('gift_budgets')
    .update({
      name: fields.name.trim(),
      bucket_id: fields.bucketId,
      sales_tax_percent: taxMilliToPercent(fields.taxMilli),
    })
    .eq('id', id)
  throwOn(error)
}

export async function deleteGiftBudget(id: string): Promise<void> {
  const { error } = await supabase.from('gift_budgets').delete().eq('id', id)
  throwOn(error)
}

/** Start over: every gift on the budget comes off; people and budgets stay. */
export async function clearGiftBudgetItems(personIds: readonly string[]): Promise<void> {
  // Ids go in the request URL, so a budget with many people clears in batches.
  for (let i = 0; i < personIds.length; i += CLEAR_BATCH_PEOPLE) {
    const batch = personIds.slice(i, i + CLEAR_BATCH_PEOPLE)
    const { error } = await supabase.from('gift_budget_items').delete().in('person_id', batch)
    throwOn(error)
  }
}

const CLEAR_BATCH_PEOPLE = 100

export interface GiftPersonFields {
  name: string
  budgetCents: bigint
}

export async function addGiftPerson(
  familyId: string,
  budgetId: string,
  fields: GiftPersonFields,
  sortOrder: number,
): Promise<string> {
  const { data, error } = await supabase
    .from('gift_budget_people')
    .insert({
      family_id: familyId,
      budget_id: budgetId,
      name: fields.name.trim(),
      budget_cents: Number(fields.budgetCents),
      sort_order: sortOrder,
    })
    .select('id')
    .single()
  throwOn(error)
  return data!.id
}

export async function updateGiftPerson(id: string, fields: GiftPersonFields): Promise<void> {
  const { error } = await supabase
    .from('gift_budget_people')
    .update({ name: fields.name.trim(), budget_cents: Number(fields.budgetCents) })
    .eq('id', id)
  throwOn(error)
}

export async function deleteGiftPerson(id: string): Promise<void> {
  const { error } = await supabase.from('gift_budget_people').delete().eq('id', id)
  throwOn(error)
}

/** Save rows in this order (only the rows whose place changed). */
async function saveOrder(
  table: 'gift_budget_people' | 'gift_budget_items',
  rows: readonly { id: string; sortOrder: number }[],
  orderedIds: readonly string[],
): Promise<void> {
  const current = new Map(rows.map((r) => [r.id, r.sortOrder]))
  for (const [index, id] of orderedIds.entries()) {
    if (current.get(id) === index) continue
    const { error } = await supabase.from(table).update({ sort_order: index }).eq('id', id)
    throwOn(error)
  }
}

/** Save a budget's people in this order. */
export function reorderGiftPeople(people: readonly GiftPerson[], orderedIds: readonly string[]): Promise<void> {
  return saveOrder('gift_budget_people', people, orderedIds)
}

/** Save a person's gifts in this order. */
export function reorderGiftItems(items: readonly GiftItem[], orderedIds: readonly string[]): Promise<void> {
  return saveOrder('gift_budget_items', items, orderedIds)
}

/**
 * The person's other gifts already carrying this tag # (trimmed, any case), in
 * list order. Shared tags are allowed (two gifts in one box); the gift sheet
 * just says so, which catches a typo.
 */
export function giftsSharingTag(
  items: readonly { id: string; name: string; tag: string | null }[],
  tag: string,
  exceptId: string | null,
): string[] {
  const wanted = tag.trim().toLowerCase()
  if (!wanted) return []
  return items.filter((i) => i.id !== exceptId && i.tag?.trim().toLowerCase() === wanted).map((i) => i.name)
}

/** Row ids with one moved up or down; null at an end. */
export function movedIds(rows: readonly { id: string }[], id: string, direction: 'up' | 'down'): string[] | null {
  const ids = rows.map((r) => r.id)
  const from = ids.indexOf(id)
  if (from === -1) return null
  const to = direction === 'up' ? from - 1 : from + 1
  if (to < 0 || to >= ids.length) return null
  ids.splice(from, 1)
  ids.splice(to, 0, id)
  return ids
}

export interface GiftItemFields {
  name: string
  tag: string | null
  priceCents: bigint | null
  addTax: boolean
  status: GiftStatus
}

function itemColumns(fields: GiftItemFields) {
  const tag = fields.tag?.trim() || null
  return {
    name: fields.name.trim(),
    tag,
    price_cents: fields.priceCents === null ? null : Number(fields.priceCents),
    add_tax: fields.addTax,
    status: fields.status,
  }
}

export async function addGiftItem(
  familyId: string,
  personId: string,
  fields: GiftItemFields,
  sortOrder: number,
): Promise<string> {
  const { data, error } = await supabase
    .from('gift_budget_items')
    .insert({ family_id: familyId, person_id: personId, sort_order: sortOrder, ...itemColumns(fields) })
    .select('id')
    .single()
  throwOn(error)
  return data!.id
}

export async function updateGiftItem(id: string, fields: GiftItemFields): Promise<void> {
  const { error } = await supabase.from('gift_budget_items').update(itemColumns(fields)).eq('id', id)
  throwOn(error)
}

export async function deleteGiftItem(id: string): Promise<void> {
  const { error } = await supabase.from('gift_budget_items').delete().eq('id', id)
  throwOn(error)
}

// ---------------------------------------------------------------------------
// Which people rows are open, and which budget cards are folded: per row, per
// device (like the plan's View).
// ---------------------------------------------------------------------------

const OPEN_STORAGE_PREFIX = 'bucketmymoney_gift_open:'
const FOLDED_STORAGE_PREFIX = 'bucketmymoney_gift_folded:'

export function giftOpenStorageKey(memberId: string): string {
  return `${OPEN_STORAGE_PREFIX}${memberId}`
}

export function giftFoldedStorageKey(memberId: string): string {
  return `${FOLDED_STORAGE_PREFIX}${memberId}`
}

function readIdSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [])
  } catch {
    return new Set()
  }
}

function writeIdSet(key: string, ids: ReadonlySet<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify([...ids]))
  } catch {
    // private mode: simply not remembered
  }
}

export function readOpenPeople(memberId: string): Set<string> {
  return readIdSet(giftOpenStorageKey(memberId))
}

export function writeOpenPeople(memberId: string, open: ReadonlySet<string>): void {
  writeIdSet(giftOpenStorageKey(memberId), open)
}

export function readFoldedBudgets(memberId: string): Set<string> {
  return readIdSet(giftFoldedStorageKey(memberId))
}

export function writeFoldedBudgets(memberId: string, folded: ReadonlySet<string>): void {
  writeIdSet(giftFoldedStorageKey(memberId), folded)
}
