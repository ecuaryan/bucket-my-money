export const FLOAT_ENDPOINT_KEY = '__float__'

export function endpointKey(id: string | null): string {
  return id ?? FLOAT_ENDPOINT_KEY
}

/** Default From/To when opening Move money from a tapped bucket row. */
export function defaultMoveMoneyEndpoints(
  initialBucketId: string,
  bucketBalanceById: ReadonlyMap<string, number>,
): { fromKey: string; toKey: string } {
  const tappedBalance = bucketBalanceById.get(initialBucketId) ?? 0

  // A bucket with money opens as a move out of it (the usual "I spent this").
  // An empty or overspent bucket has nothing to move: open it as a refill from
  // Unbucketed, whatever Unbucketed holds (moving out would only dig deeper).
  if (tappedBalance <= 0) {
    return { fromKey: FLOAT_ENDPOINT_KEY, toKey: initialBucketId }
  }
  return { fromKey: initialBucketId, toKey: FLOAT_ENDPOINT_KEY }
}
