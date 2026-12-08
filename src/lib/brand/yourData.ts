/** User-facing copy — Settings → Your data (docs/DATA_RIGHTS.md). Import from `@/lib/brand`. */

export const YOUR_DATA_TITLE = 'Your data'

export const YOUR_DATA_DOWNLOAD = 'Download my data'
export const YOUR_DATA_DOWNLOADING = 'Preparing…'
export const YOUR_DATA_DOWNLOAD_FAILED = "Couldn’t download your data. Try again."

export const DELETE_HOUSEHOLD_LABEL = 'Delete household'
export const DELETE_HOUSEHOLD_CONFIRM_TITLE = 'Delete this household?'
export const DELETE_HOUSEHOLD_CONFIRM_BODY =
  'Everyone’s sign-in, buckets, history and bank links are deleted, kids included. This can’t be undone.'
export const DELETE_HOUSEHOLD_CONFIRM = 'Delete'
/** Typed before Delete unlocks, so two stray taps can't delete a household. */
export const DELETE_HOUSEHOLD_TYPE_WORD = 'DELETE'
export const DELETE_HOUSEHOLD_TYPE_LABEL = `Type ${DELETE_HOUSEHOLD_TYPE_WORD} to confirm`
export const DELETE_HOUSEHOLD_BUSY = 'Deleting…'

export const LEAVE_HOUSEHOLD_LABEL = 'Leave household'
export const LEAVE_HOUSEHOLD_CONFIRM_TITLE = 'Leave this household?'
export const LEAVE_HOUSEHOLD_CONFIRM_BODY =
  'Your sign-in is deleted. Your buckets and history stay with the household.'
export const LEAVE_HOUSEHOLD_CONFIRM = 'Leave'
export const LEAVE_HOUSEHOLD_BUSY = 'Leaving…'

/** delete_household / leave_household need a sign-in from the last 10 minutes. */
export const REAUTH_TITLE = 'Sign in again to continue'
export const REAUTH_BODY = 'This needs a sign-in from the last few minutes.'
export const REAUTH_CONFIRM = 'Sign in again'
