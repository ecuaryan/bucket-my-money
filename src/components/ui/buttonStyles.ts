/**
 * Sheet action buttons: 40px tall and rounded-lg like the fields (fieldStyles.ts)
 * and ConfirmSheet, with one hover and one disabled look. Add layout classes
 * (`flex-1`, `w-full`) at the call site.
 */
export const SHEET_PRIMARY_BUTTON =
  'rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50'

/** Outlined Cancel beside a full-width primary (matches ConfirmSheet's Cancel). */
export const SHEET_SECONDARY_BUTTON =
  'rounded-lg px-4 py-2.5 text-sm font-medium text-zinc-300 ring-1 ring-inset ring-zinc-700 transition hover:bg-zinc-800 disabled:opacity-50'

/** Text-only Cancel in a compact, right-aligned action row. */
export const SHEET_GHOST_BUTTON =
  'rounded-lg px-4 py-2.5 text-sm font-semibold text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-50'
