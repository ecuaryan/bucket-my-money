/**
 * Gift budget copy (docs/GIFT_BUDGETS.md). One vocabulary: customers see
 * **Gift budget**; code and tables use `gift_budget_*`. No subtitles or helper
 * text (BRAND.md § Voice).
 */

import type { GiftStatus } from '../giftBudgetMath'

export const GIFT_BUDGETS_TITLE = 'Gift budgets'
export const GIFT_BUDGET_ADD_LABEL = 'Add gift budget'
export const GIFT_BUDGET_LOADING_ARIA_LABEL = 'Loading gift budgets'
export const GIFT_BUDGET_LOAD_ERROR = 'Couldn’t refresh gift budgets.'
export const GIFT_BUDGET_LOAD_ERROR_TITLE = 'Couldn’t load gift budgets'
export const GIFT_BUDGET_EDIT_LABEL = 'Edit'
/** A linked bucket's options menu: opens its gift budget on the Plan tab. */
export const GIFT_LIST_MENU_LABEL = 'Gift list'
/** Screen readers: which Edit this is (a budget or a person). */
export function giftEditAria(name: string): string {
  return `Edit ${name}`
}

export const GIFT_BUDGET_NEW_TITLE = 'Add gift budget'
export const GIFT_BUDGET_EDIT_TITLE = 'Edit gift budget'
export const GIFT_BUDGET_NAME_LABEL = 'Name'
export const GIFT_BUDGET_BUCKET_LABEL = 'Saved in bucket'
export const GIFT_BUDGET_NO_BUCKET_OPTION = 'None'
export const GIFT_BUDGET_TAX_LABEL = 'Sales tax'
export const GIFT_BUDGET_INVALID_TAX = 'Enter a percent from 0 to 25, like 6 or 8.875.'

export const GIFT_BUDGET_TOTAL_BUDGET_LABEL = 'Budget'
export const GIFT_BUDGET_TOTAL_GIFTS_LABEL = 'Gifts'
export const GIFT_BUDGET_TOTAL_LEFT_LABEL = 'Left'

/** The move sheet calls a bucket → Unbucketed move "Unbucket"; the button matches. */
export function giftBudgetMoveLabel(amount: string): string {
  return `Unbucket ${amount}`
}
export function giftBudgetBucketShort(amount: string): string {
  return `Short ${amount}`
}

export const GIFT_STATUS_LABELS: Record<GiftStatus, string> = {
  to_buy: 'To buy',
  ordered: 'Ordered',
  bought: 'Bought',
  wrapped: 'Wrapped',
  return: 'Return',
}
export const GIFT_STATUS_FILTER_LABEL = 'Show gifts by status'
export function giftStatusFilterAria(status: string, count: number): string {
  return `${status}, ${count} ${count === 1 ? 'gift' : 'gifts'}`
}

export const GIFT_PERSON_ADD_LABEL = 'Add person'
export const GIFT_PERSON_NEW_TITLE = 'Add person'
export const GIFT_PERSON_EDIT_TITLE = 'Edit person'
export const GIFT_PERSON_NAME_LABEL = 'Name'
export const GIFT_PERSON_BUDGET_LABEL = 'Budget'
export const GIFT_PERSON_DELETE_LABEL = 'Delete person'
export function giftPersonDeleteTitle(name: string): string {
  return `Delete ${name}?`
}
export function giftPersonDeleteBody(giftCount: number): string {
  if (giftCount === 0) return 'They come off the list.'
  return `They and their ${giftCount === 1 ? 'gift' : `${giftCount} gifts`} come off the list.`
}
export function giftPersonSummaryAria(name: string, gifts: string, budget: string, left: string): string {
  return `${name}: ${gifts} of ${budget}, ${left} left`
}

export const GIFT_ADD_LABEL = 'Add gift'
export function giftNewTitle(personName: string): string {
  return `Add gift for ${personName}`
}
export function giftEditTitle(personName: string): string {
  return `Edit gift for ${personName}`
}
export const GIFT_NAME_LABEL = 'Gift'
export const GIFT_TAG_LABEL = 'Tag #'
export const GIFT_PRICE_LABEL = 'Price'
export const GIFT_STATUS_LABEL = 'Status'
export function giftAddTaxLabel(rate: string): string {
  return `Add ${rate}% sales tax`
}
export const GIFT_DELETE_LABEL = 'Delete gift'
/** Gift sheet, under Tag #: the person's other gifts with this tag (same box, or a typo). */
export function giftTagSharedNote(tag: string, names: readonly string[]): string {
  const list =
    names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return `Tag ${tag.trim()} is also on ${list}.`
}
export function giftDeleteTitle(name: string): string {
  return `Delete ${name}?`
}
export function giftDeleteBody(personName: string): string {
  return `It comes off ${personName}’s list.`
}
export function giftTagAria(tag: string): string {
  return `Tag ${tag}`
}

export const GIFT_BUDGET_START_OVER_LABEL = 'Start over'
export const GIFT_BUDGET_STARTING_OVER_LABEL = 'Starting over…'
export function giftBudgetStartOverTitle(name: string): string {
  return `Start ${name} over?`
}
export const GIFT_BUDGET_START_OVER_BODY = 'Every gift comes off. The people and their budgets stay.'
export const GIFT_BUDGET_DELETE_LABEL = 'Delete gift budget'
export function giftBudgetDeleteTitle(name: string): string {
  return `Delete ${name}?`
}
export const GIFT_BUDGET_DELETE_BODY = 'Its people and gifts come off. The bucket and its money stay.'

