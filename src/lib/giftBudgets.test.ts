import { describe, expect, it } from 'vitest'
import { movedPersonIds, nextSortOrder, type GiftPerson } from './giftBudgets'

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
