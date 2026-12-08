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

/**
 * Small action buttons inside list rows, cards and inline panels (Give/Take,
 * Edit/Run now, Unlink, Try again): 32px tall like the round icon buttons,
 * rounded-lg like everything else, a tinted fill and thin ring. Pills are only
 * for chips and status (bucket suggestions, "Refreshed 1h ago").
 *
 * Hovers use `enabled:` so a disabled button (which may carry a `title`
 * explaining why) doesn't light up.
 */
export const COMPACT_BUTTON =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-lg px-3 text-xs font-semibold ring-1 ring-inset transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-50'

export const COMPACT_NEUTRAL_BUTTON = `${COMPACT_BUTTON} bg-zinc-800 text-zinc-200 ring-zinc-700 enabled:hover:bg-zinc-700`
export const COMPACT_PRIMARY_BUTTON = `${COMPACT_BUTTON} bg-emerald-500/15 text-emerald-300 ring-emerald-500/30 enabled:hover:bg-emerald-500/25`
export const COMPACT_DANGER_BUTTON = `${COMPACT_BUTTON} bg-red-500/10 text-red-300 ring-red-500/30 enabled:hover:bg-red-500/20`
export const COMPACT_CAUTION_BUTTON = `${COMPACT_BUTTON} bg-amber-500/10 text-amber-200 ring-amber-500/30 enabled:hover:bg-amber-500/20`
