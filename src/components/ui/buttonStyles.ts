/**
 * Sheet action buttons: one height (40px, like ConfirmSheet), one hover and one
 * disabled look. The call site adds the corner radius to match the fields in
 * the same sheet (`rounded-lg` or `rounded-xl`) plus any layout (`flex-1`,
 * `w-full`).
 */
export const SHEET_PRIMARY_BUTTON =
  'bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50'

/** Outlined Cancel beside a full-width primary (matches ConfirmSheet's Cancel). */
export const SHEET_SECONDARY_BUTTON =
  'px-4 py-2.5 text-sm font-medium text-zinc-300 ring-1 ring-inset ring-zinc-700 transition hover:bg-zinc-800 disabled:opacity-50'

/** Text-only Cancel in a compact, right-aligned action row. */
export const SHEET_GHOST_BUTTON =
  'px-4 py-2.5 text-sm font-semibold text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-50'
