/** Inline hint + over-limit error under money amount fields (Give, Move). */
type Props = {
  id: string
  /** Shown in zinc when the amount is within the limit (or empty). */
  availableHint: string | null
  /** Shown in red when the amount exceeds the limit. */
  overdraftMessage: string | null
  /** Shown in red, same size as the hint, when the amount is allowed but
   *  leaves the source below $0 (not an error, so no alert role). */
  belowZeroHint?: string | null
}

export function AmountLimitHint({
  id,
  availableHint,
  overdraftMessage,
  belowZeroHint = null,
}: Props) {
  if (overdraftMessage) {
    return (
      <p id={id} role="alert" className="mt-1.5 text-sm text-red-300">
        {overdraftMessage}
      </p>
    )
  }
  if (belowZeroHint) {
    return (
      <p id={id} className="mt-1.5 text-xs text-red-500">
        {belowZeroHint}
      </p>
    )
  }
  if (availableHint) {
    return (
      <p id={id} className="mt-1.5 text-xs text-zinc-400">
        {availableHint}
      </p>
    )
  }
  return null
}
