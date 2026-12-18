/** Shown when demo hide-amounts is on — similar width to typical currency. */
export const HIDDEN_MONEY_LABEL = '$•••.••'

/**
 * The sign for every amount below zero. A real minus is as wide as a digit and
 * sits at its mid-height; the hyphen Intl prints is short and easy to miss. The
 * word joiner after it keeps a narrow cell from breaking between it and the "$".
 */
export const MINUS_SIGN = '\u2212\u2060'

/** Swap the hyphen Intl prints for `MINUS_SIGN`. */
export function withMinusSign(formatted: string): string {
  return formatted.replace('-', MINUS_SIGN)
}

const wholeDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

const withCents = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatMoney(
  amount: number,
  hidden = false,
): string {
  if (hidden) return HIDDEN_MONEY_LABEL
  if (!Number.isFinite(amount)) return HIDDEN_MONEY_LABEL
  // `|| 0` turns -0 into 0, so a float sum just below zero (e.g. -1e-16)
  // reads "$0", not "−$0".
  const cents = Math.round(amount * 100) || 0
  const normalized = cents / 100
  if (cents % 100 === 0) return withMinusSign(wholeDollars.format(normalized))
  return withMinusSign(withCents.format(normalized))
}
