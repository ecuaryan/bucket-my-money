import { describe, expect, it } from 'vitest'
import { giftsSharingTag, movedIds, nextSortOrder, type GiftPerson } from './giftBudgets'

function person(id: string, sortOrder: number): GiftPerson {
  return { id, budgetId: 'b', name: id, budgetCents: 0n, sortOrder, items: [] }
}

describe('nextSortOrder', () => {
  it('lands a new row after the last one', () => {
    expect(nextSortOrder([])).toBe(0)
    expect(nextSortOrder([{ sortOrder: 0 }, { sortOrder: 4 }, { sortOrder: 2 }])).toBe(5)
  })
})

describe('movedIds', () => {
  const people = [person('a', 0), person('b', 1), person('c', 2)]
  it('moves one person up or down', () => {
    expect(movedIds(people, 'b', 'up')).toEqual(['b', 'a', 'c'])
    expect(movedIds(people, 'b', 'down')).toEqual(['a', 'c', 'b'])
  })
  it('is null at an end or for someone not on the list', () => {
    expect(movedIds(people, 'a', 'up')).toBeNull()
    expect(movedIds(people, 'c', 'down')).toBeNull()
    expect(movedIds(people, 'zz', 'up')).toBeNull()
  })
})

describe('giftsSharingTag', () => {
  const items = [
    { id: 'a', name: 'keyboard clickers', tag: '2' },
    { id: 'b', name: 'Ono roller', tag: ' 2 ' },
    { id: 'c', name: 'silicone glue', tag: '1' },
    { id: 'd', name: 'nerd clusters', tag: null },
    { id: 'e', name: 'box', tag: 'A' },
  ]
  it('names the other gifts with that tag, in order', () => {
    expect(giftsSharingTag(items, '2', null)).toEqual(['keyboard clickers', 'Ono roller'])
    expect(giftsSharingTag(items, ' 2', 'a')).toEqual(['Ono roller'])
  })
  it('ignores case, its own row and blank tags', () => {
    expect(giftsSharingTag(items, 'a', null)).toEqual(['box'])
    expect(giftsSharingTag(items, '1', 'c')).toEqual([])
    expect(giftsSharingTag(items, '  ', null)).toEqual([])
    expect(giftsSharingTag(items, '9', null)).toEqual([])
  })
})
