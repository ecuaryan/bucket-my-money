/** A bucket below $0 is a hole: overspent until it is refilled. */
export function isBucketHole(bucket: { allocated_amount: number | string }): boolean {
  return Number(bucket.allocated_amount) < 0
}

/** Classes for a bucket row's `<li>`: a hole needs its own stacking context so
 *  the red backdrop sits above the card but under the row's content. */
export function bucketRowHoleClass(bucket: { allocated_amount: number | string }): string {
  return isBucketHole(bucket)
    ? 'relative isolate '
    : ''
}
