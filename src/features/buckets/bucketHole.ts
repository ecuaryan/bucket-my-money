/** A bucket below $0 is a hole: overspent until it is refilled. */
export function isBucketHole(bucket: { allocated_amount: number | string }): boolean {
  return Number(bucket.allocated_amount) < 0
}

/** Classes for a bucket row's `<li>`: positions the red backdrop. No stacking
 *  context (no `isolate` or z-index), or the row's menu would be trapped under
 *  the rows below it. The backdrop comes first in the row and its siblings are
 *  positioned, so they paint on top of it. */
export function bucketRowHoleClass(bucket: { allocated_amount: number | string }): string {
  return isBucketHole(bucket) ? 'relative ' : ''
}
