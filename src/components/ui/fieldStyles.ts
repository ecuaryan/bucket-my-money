/**
 * Form fields share one shape: 40px tall (the same as buttons), rounded-lg, a
 * thin inset ring, and an emerald focus outline. Compact controls inside list
 * rows, filter bars and the Plan table keep their own smaller size.
 *
 * Compose the parts when a field needs a different font or color, so two
 * utilities never fight over the same property.
 */

/** Shape, background and focus outline, without size, color tone or padding. */
export const FIELD_SHELL =
  'block w-full rounded-lg border-0 bg-zinc-950 ring-1 ring-inset placeholder:text-zinc-500 focus:outline focus:outline-2 disabled:opacity-50'

/** Normal ring, text and focus colors. */
export const FIELD_TONE = 'text-zinc-300 ring-zinc-700 focus:outline-emerald-400'

/** Error ring (e.g. an amount over what is available). */
export const FIELD_TONE_INVALID = 'text-zinc-300 ring-red-500/60 focus:outline-red-400'

/**
 * Text input, select or textarea. Selects get a fixed height because Chrome
 * draws them 1px shorter than inputs with the same padding.
 */
export const FIELD = `${FIELD_SHELL} ${FIELD_TONE} px-3 py-2.5 text-sm [&:is(select)]:h-10`

/** Money amount with a "$" at left-3. */
export function amountFieldClass(invalid = false): string {
  return `${FIELD_SHELL} ${invalid ? FIELD_TONE_INVALID : FIELD_TONE} py-2.5 pl-7 pr-3 text-sm tabular-nums`
}

/** Four-digit PIN entry (sign-in, Settings, Admin). */
export const PIN_FIELD =
  'block w-full rounded-lg border-0 bg-zinc-950 px-4 py-4 text-center text-2xl tracking-[0.5em] text-zinc-300 ring-1 ring-inset ring-zinc-700 placeholder:text-zinc-600 focus:outline focus:outline-2 focus:outline-emerald-400'
