import { describe, expect, it } from 'vitest'
import {
  FLOAT_ENDPOINT_KEY,
  UNPICKED_ENDPOINT_KEY,
  defaultMoveMoneyEndpoints,
} from '@/features/buckets/moveMoneyDefaults'

const BUCKET_A = 'bucket-a'
const refill = { fromKey: UNPICKED_ENDPOINT_KEY, toKey: BUCKET_A }
const moveOut = { fromKey: BUCKET_A, toKey: FLOAT_ENDPOINT_KEY }

describe('defaultMoveMoneyEndpoints', () => {
  it('opens a bucket with money as a move out of it', () => {
    expect(defaultMoveMoneyEndpoints(BUCKET_A, new Map([[BUCKET_A, 50]]))).toEqual(
      moveOut,
    )
  })

  it('opens an empty bucket as a refill with From left to pick', () => {
    expect(defaultMoveMoneyEndpoints(BUCKET_A, new Map([[BUCKET_A, 0]]))).toEqual(
      refill,
    )
  })

  it('opens an overspent (negative) bucket as a refill with From left to pick', () => {
    expect(defaultMoveMoneyEndpoints(BUCKET_A, new Map([[BUCKET_A, -20]]))).toEqual(
      refill,
    )
  })

  it('treats an unknown bucket as empty', () => {
    expect(defaultMoveMoneyEndpoints(BUCKET_A, new Map())).toEqual(refill)
  })
})
