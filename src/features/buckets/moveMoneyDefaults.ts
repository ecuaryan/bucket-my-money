export const FLOAT_ENDPOINT_KEY = '__float__'

/** A picker left blank on purpose: the user has to choose before moving. */
export const UNPICKED_ENDPOINT_KEY = ''

export function endpointKey(id: string | null): string {
  return id ?? FLOAT_ENDPOINT_KEY
}

/** Default From/To when opening Move money from a tapped bucket row. */
export function defaultMoveMoneyEndpoints(
  initialBucketId: string,
  bucketBalanceById: ReadonlyMap<string, number>,
): { fromKey: string; toKey: string } {
  const tappedBalance = bucketBalanceById.get(initialBucketId) ?? 0

  // A bucket with money opens as a move out of it to Unbucketed (the usual
  // "I spent this"). An empty or overspent bucket is being filled, and the
  // money often comes from another bucket rather than Unbucketed, so From
  // opens blank: the move can't go until the user picks where it comes from.
  if (tappedBalance <= 0) {
    return { fromKey: UNPICKED_ENDPOINT_KEY, toKey: initialBucketId }
  }
  return { fromKey: initialBucketId, toKey: FLOAT_ENDPOINT_KEY }
}
