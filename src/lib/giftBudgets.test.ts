import { describe, expect, it } from 'vitest'
import { movedPersonIds, nextSortOrder, needsByBucket, type GiftBudget, type GiftPerson } from './giftBudgets'

function person(id: string, sortOrder: number): GiftPerson {
  return { id, budgetId: 'b', name: id, budgetCents: 0n, sortOrder, items: [] }
}

describe('nextSortOrder', () => {
  it('lands a new row after the last one', () => {
    expect(nextSortOrder([])).toBe(0)
    expect(nextSortOrder([{ sortOrder: 0 }, { sortOrder: 4 }, { sortOrder: 2 }])).toBe(5)
  })
})

describe('movedPersonIds', () => {
  const people = [person('a', 0), person('b', 1), person('c', 2)]
  it('moves one person up or down', () => {
    expect(movedPersonIds(people, 'b', 'up')).toEqual(['b', 'a', 'c'])
    expect(movedPersonIds(people, 'b', 'down')).toEqual(['a', 'c', 'b'])
  })
  it('is null at an end or for someone not on the list', () => {
    expect(movedPersonIds(people, 'a', 'up')).toBeNull()
    expect(movedPersonIds(people, 'c', 'down')).toBeNull()
    expect(movedPersonIds(people, 'zz', 'up')).toBeNull()
  })
})

describe('needsByBucket', () => {
  function budget(id: string, bucketId: string | null, budgetCents: bigint, paidCents: bigint): GiftBudget {
    return {
      id,
      name: id,
      bucketId,
      taxMilli: 0n,
      sortOrder: 0,
      people: [
        {
          ...person(`${id}-p`, 0),
          budgetId: id,
          budgetCents,
          items: [
            {
              id: `${id}-g`,
              personId: `${id}-p`,
              name: 'Gift',
              tag: null,
              priceCents: paidCents,
              addTax: false,
              status: 'bought',
              sortOrder: 0,
            },
          ],
        },
      ],
    }
  }

  it('adds up every budget on the same bucket', () => {
    const byBucket = needsByBucket([
      budget('christmas', 'gifts', 10000n, 2500n),
      budget('birthdays', 'gifts', 10000n, 0n),
      budget('other', 'other-bucket', 5000n, 5000n),
      budget('loose', null, 9000n, 0n),
    ])
    expect(byBucket.get('gifts')).toEqual({ stillToSpendCents: 7500n + 10000n, budgetCents: 20000n })
    expect(byBucket.get('other-bucket')).toEqual({ stillToSpendCents: 0n, budgetCents: 5000n })
    expect(byBucket.size).toBe(2)
  })
})
