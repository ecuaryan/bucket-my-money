import { describe, expect, it } from 'vitest'
import {
  addMember,
  createAdminFamily,
  insertBucket,
  serviceClient,
  userClient,
  type Db,
} from './fixtures'

// Migration 130: gift budgets (docs/GIFT_BUDGETS.md). Adults of the family read
// and write all three tables; children see nothing; every reference stays in
// one family; a budget's bucket is a household bucket.

async function seedBudget(familyId: string, name = 'Christmas') {
  const svc = serviceClient()
  const { data: budget, error: budgetError } = await svc
    .from('gift_budgets')
    .insert({ family_id: familyId, name, sales_tax_percent: 6 })
    .select('id')
    .single()
  if (budgetError) throw budgetError
  const { data: person, error: personError } = await svc
    .from('gift_budget_people')
    .insert({ family_id: familyId, budget_id: budget.id, name: 'Jake', budget_cents: 20000 })
    .select('id')
    .single()
  if (personError) throw personError
  const { data: item, error: itemError } = await svc
    .from('gift_budget_items')
    .insert({ family_id: familyId, person_id: person.id, name: 'Beyblades', tag: '4', price_cents: 3997 })
    .select('id')
    .single()
  if (itemError) throw itemError
  return { budgetId: budget.id, personId: person.id, itemId: item.id }
}

async function counts(client: Db) {
  const [b, p, i] = await Promise.all([
    client.from('gift_budgets').select('id'),
    client.from('gift_budget_people').select('id'),
    client.from('gift_budget_items').select('id'),
  ])
  return { budgets: b.data?.length ?? -1, people: p.data?.length ?? -1, items: i.data?.length ?? -1 }
}

describe('gift budgets: read access', () => {
  it('admins and shared members read everything; a child reads nothing', async () => {
    const family = await createAdminFamily('gift-read')
    const member = await addMember(family.familyId, 'member', 'Steph')
    const kid = await addMember(family.familyId, 'child', 'Jake')
    await seedBudget(family.familyId)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const shared = await userClient(member.email, member.password)
    expect(await counts(admin)).toEqual({ budgets: 1, people: 1, items: 1 })
    expect(await counts(shared)).toEqual({ budgets: 1, people: 1, items: 1 })

    const child = await userClient(kid.email, kid.password)
    expect(await counts(child)).toEqual({ budgets: 0, people: 0, items: 0 })
  })

  it('a household never sees another household’s gift budgets', async () => {
    const a = await createAdminFamily('gift-iso-a')
    const b = await createAdminFamily('gift-iso-b')
    await seedBudget(a.familyId)
    const adminB = await userClient(b.adminEmail, b.adminPassword)
    expect(await counts(adminB)).toEqual({ budgets: 0, people: 0, items: 0 })
  })
})

describe('gift budgets: writes', () => {
  it('a shared member adds, edits and deletes people and gifts', async () => {
    const family = await createAdminFamily('gift-shared-crud')
    const member = await addMember(family.familyId, 'member', 'Steph')
    const { budgetId } = await seedBudget(family.familyId)
    const shared = await userClient(member.email, member.password)

    const { data: person, error: personError } = await shared
      .from('gift_budget_people')
      .insert({ family_id: family.familyId, budget_id: budgetId, name: 'Ty', budget_cents: 20000 })
      .select('id')
      .single()
    expect(personError).toBeNull()

    const { data: item, error: itemError } = await shared
      .from('gift_budget_items')
      .insert({ family_id: family.familyId, person_id: person!.id, name: 'Gymnastics bar', tag: '5', status: 'ordered' })
      .select('id, status, add_tax, price_cents')
      .single()
    expect(itemError).toBeNull()
    expect(item).toMatchObject({ status: 'ordered', add_tax: true, price_cents: null })

    expect(
      (await shared.from('gift_budget_items').update({ status: 'bought', price_cents: 12719 }).eq('id', item!.id)).error,
    ).toBeNull()
    // Wrapped is a status again (migration 132); an unknown one isn't.
    expect(
      (await shared.from('gift_budget_items').update({ status: 'wrapped' }).eq('id', item!.id)).error,
    ).toBeNull()
    expect(
      (await shared.from('gift_budget_items').update({ status: 'opened' }).eq('id', item!.id)).error,
    ).not.toBeNull()
    expect((await shared.from('gift_budget_people').delete().eq('id', person!.id)).error).toBeNull()
    // Deleting a person takes their gifts with them.
    const { data: left } = await serviceClient().from('gift_budget_items').select('id').eq('id', item!.id)
    expect(left).toEqual([])
  })

  it('a child cannot write any of the three tables', async () => {
    const family = await createAdminFamily('gift-child-write')
    const kid = await addMember(family.familyId, 'child', 'Adri')
    const { budgetId, personId, itemId } = await seedBudget(family.familyId)
    const child = await userClient(kid.email, kid.password)

    expect((await child.from('gift_budgets').insert({ family_id: family.familyId, name: 'Mine' })).error).not.toBeNull()
    expect(
      (await child.from('gift_budget_people').insert({ family_id: family.familyId, budget_id: budgetId, name: 'Me' })).error,
    ).not.toBeNull()
    expect(
      (await child.from('gift_budget_items').insert({ family_id: family.familyId, person_id: personId, name: 'Peek' })).error,
    ).not.toBeNull()

    // Updates and deletes match no rows (RLS hides them); nothing changes.
    await child.from('gift_budget_items').update({ name: 'Changed' }).eq('id', itemId)
    await child.from('gift_budget_items').delete().eq('id', itemId)
    const { data } = await serviceClient().from('gift_budget_items').select('name').eq('id', itemId).single()
    expect(data?.name).toBe('Beyblades')
  })

  it('cannot attach rows to another household’s budget or person', async () => {
    const a = await createAdminFamily('gift-cross-a')
    const b = await createAdminFamily('gift-cross-b')
    const { budgetId, personId } = await seedBudget(a.familyId)
    const adminB = await userClient(b.adminEmail, b.adminPassword)

    // Own family id, other family's parent row: the composite FK refuses it.
    expect(
      (await adminB.from('gift_budget_people').insert({ family_id: b.familyId, budget_id: budgetId, name: 'Sneaky' })).error,
    ).not.toBeNull()
    expect(
      (await adminB.from('gift_budget_items').insert({ family_id: b.familyId, person_id: personId, name: 'Sneaky' })).error,
    ).not.toBeNull()
    // Other family's id: RLS refuses it.
    expect(
      (await adminB.from('gift_budget_items').insert({ family_id: a.familyId, person_id: personId, name: 'Sneaky' })).error,
    ).not.toBeNull()
  })

  it('a budget’s bucket must be one of the household’s own buckets', async () => {
    const family = await createAdminFamily('gift-bucket')
    const other = await createAdminFamily('gift-bucket-other')
    const kid = await addMember(family.familyId, 'child', 'Zac')
    const svc = serviceClient()
    const fund = await insertBucket(svc, family.familyId, 'Christmas Fund', null, 1550)
    const kidBucket = await insertBucket(svc, family.familyId, 'Zac’s', kid.memberId)
    const otherBucket = await insertBucket(svc, other.familyId, 'Theirs', null)
    const admin = await userClient(family.adminEmail, family.adminPassword)

    const { data: budget, error } = await admin
      .from('gift_budgets')
      .insert({ family_id: family.familyId, name: 'Christmas 2026', bucket_id: fund, sales_tax_percent: 8.875 })
      .select('id, sales_tax_percent')
      .single()
    expect(error).toBeNull()
    expect(Number(budget!.sales_tax_percent)).toBe(8.875)

    expect((await admin.from('gift_budgets').update({ bucket_id: kidBucket }).eq('id', budget!.id)).error).not.toBeNull()
    expect((await admin.from('gift_budgets').update({ bucket_id: otherBucket }).eq('id', budget!.id)).error).not.toBeNull()

    // Deleting the bucket keeps the budget, unlinked.
    expect((await svc.from('buckets').delete().eq('id', fund)).error).toBeNull()
    const { data: after } = await svc.from('gift_budgets').select('bucket_id').eq('id', budget!.id).single()
    expect(after?.bucket_id).toBeNull()
  })

  it('checks names, tags, amounts, statuses and the tax rate', async () => {
    const family = await createAdminFamily('gift-checks')
    const { budgetId, personId } = await seedBudget(family.familyId)
    const admin = await userClient(family.adminEmail, family.adminPassword)
    const item = (fields: Record<string, unknown>) =>
      admin.from('gift_budget_items').insert({ family_id: family.familyId, person_id: personId, name: 'Gift', ...fields })

    expect((await item({ name: '   ' })).error).not.toBeNull()
    expect((await item({ name: 'x'.repeat(81) })).error).not.toBeNull()
    expect((await item({ tag: '123456789' })).error).not.toBeNull()
    expect((await item({ price_cents: -1 })).error).not.toBeNull()
    expect((await item({ status: 'lost' })).error).not.toBeNull()
    expect((await item({ tag: '12', price_cents: 0, status: 'return' })).error).toBeNull()

    expect((await admin.from('gift_budgets').update({ sales_tax_percent: 25.5 }).eq('id', budgetId)).error).not.toBeNull()
    expect(
      (await admin.from('gift_budget_people').insert({ family_id: family.familyId, budget_id: budgetId, name: 'x'.repeat(41) }))
        .error,
    ).not.toBeNull()
  })
})

describe('gift budgets: household export', () => {
  it('the household export includes gift budgets with their people and gifts', async () => {
    const family = await createAdminFamily('gift-export')
    await seedBudget(family.familyId, 'Christmas 2026')
    const admin = await userClient(family.adminEmail, family.adminPassword)
    const { data, error } = await admin.rpc('export_household_data')
    expect(error).toBeNull()
    const doc = data as {
      gift_budgets: { name: string; people: { name: string; gifts: { name: string; tag: string }[] }[] }[]
    }
    expect(doc.gift_budgets).toHaveLength(1)
    expect(doc.gift_budgets[0].name).toBe('Christmas 2026')
    expect(doc.gift_budgets[0].people[0].name).toBe('Jake')
    expect(doc.gift_budgets[0].people[0].gifts[0]).toMatchObject({ name: 'Beyblades', tag: '4' })
  })
})
