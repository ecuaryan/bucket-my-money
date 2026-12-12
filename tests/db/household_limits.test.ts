import { describe, expect, it } from 'vitest'
import { addMember, createAdminFamily, insertBucket, serviceClient, userClient } from './fixtures'

// Migration 120: per-household row limits, checked after each insert
// statement on every path (client RLS, RPCs, service role).

function names(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix} ${i + 1}`)
}

describe('household limits', () => {
  it('caps buckets at 500 per household, kids included, and leaves other households alone', async () => {
    const family = await createAdminFamily('limit-buckets')
    const other = await createAdminFamily('limit-buckets-other')
    const child = await addMember(family.familyId, 'child', 'Kid')
    const svc = serviceClient()

    const fill = names('Bucket', 499).map((name) => ({ family_id: family.familyId, name, allocated_amount: 0 }))
    expect((await svc.from('buckets').insert(fill)).error).toBeNull()

    // The child's RLS shows only their own buckets; the count still sees all.
    const kid = await userClient(child.email, child.password)
    const last = await kid
      .from('buckets')
      .insert({ family_id: family.familyId, owner_member_id: child.memberId, name: 'Kid 1', allocated_amount: 0 })
    expect(last.error).toBeNull() // 500

    const over = await kid
      .from('buckets')
      .insert({ family_id: family.familyId, owner_member_id: child.memberId, name: 'Kid 2', allocated_amount: 0 })
    expect(over.error?.code).toBe('54000')
    expect(over.error?.message).toBe('A household can have up to 500 buckets.')

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const adminOver = await admin
      .from('buckets')
      .insert({ family_id: family.familyId, name: 'One more', allocated_amount: 0 })
    expect(adminOver.error?.code).toBe('54000')

    const { count } = await svc
      .from('buckets')
      .select('id', { count: 'exact', head: true })
      .eq('family_id', family.familyId)
    expect(count).toBe(500)

    await expect(insertBucket(svc, other.familyId, 'Fine', null)).resolves.toBeTruthy()
  })

  it('rolls back a whole bulk insert that crosses the member limit', async () => {
    const family = await createAdminFamily('limit-members') // 1 member
    const svc = serviceClient()
    const rows = (count: number, prefix: string) =>
      names(prefix, count).map((name) => ({ family_id: family.familyId, name, role: 'member' as const }))

    const over = await svc.from('family_members').insert(rows(25, 'Too many'))
    expect(over.error?.code).toBe('54000')
    expect(over.error?.message).toBe('A household can have up to 25 members.')
    const after = await svc
      .from('family_members')
      .select('id', { count: 'exact', head: true })
      .eq('family_id', family.familyId)
    expect(after.count).toBe(1)

    expect((await svc.from('family_members').insert(rows(24, 'Member'))).error).toBeNull() // 25
    expect((await svc.from('family_members').insert(rows(1, 'Extra'))).error?.code).toBe('54000')
  })

  it('caps bucket groups at 50 per member through the RPC', async () => {
    const family = await createAdminFamily('limit-groups')
    const admin = await userClient(family.adminEmail, family.adminPassword)
    for (let i = 1; i <= 50; i += 1) {
      expect((await admin.rpc('create_bucket_group', { p_name: `Group ${i}` })).error).toBeNull()
    }
    const over = await admin.rpc('create_bucket_group', { p_name: 'Group 51' })
    expect(over.error?.code).toBe('54000')
    expect(over.error?.message).toBe('You can have up to 50 groups.')
  })

  it('caps accounts at 100 and Auto-bucket rules at 100 per household', async () => {
    const family = await createAdminFamily('limit-accounts-rules')
    const svc = serviceClient()
    const admin = await userClient(family.adminEmail, family.adminPassword)

    const accounts = names('Cash', 100).map((account_name) => ({
      family_id: family.familyId,
      account_name,
      source: 'manual',
      account_type: 'manual',
      current_balance: 0,
    }))
    expect((await svc.from('accounts').insert(accounts)).error).toBeNull()
    const accountOver = await admin.rpc('add_manual_account', { p_amount: 1, p_label: 'One more' })
    expect(accountOver.error?.code).toBe('54000')
    expect(accountOver.error?.message).toBe('A household can have up to 100 accounts.')

    const rules = names('Rule', 100).map((name) => ({
      family_id: family.familyId,
      name,
      created_by_member_id: family.adminMemberId,
      auto_organize_type: 'manual',
    }))
    expect((await svc.from('auto_organizes').insert(rules)).error).toBeNull()
    const ruleOver = await admin.from('auto_organizes').insert({
      family_id: family.familyId,
      name: 'Rule 101',
      created_by_member_id: family.adminMemberId,
      auto_organize_type: 'manual',
    })
    expect(ruleOver.error?.code).toBe('54000')
    expect(ruleOver.error?.message).toBe('A household can have up to 100 Auto-bucket rules.')
  })

  it('caps gift budgets at 20 per household', async () => {
    const family = await createAdminFamily('limit-gift-budgets')
    const svc = serviceClient()
    const rows = Array.from({ length: 20 }, (_, i) => ({ family_id: family.familyId, name: `Budget ${i + 1}` }))
    expect((await svc.from('gift_budgets').insert(rows)).error).toBeNull()
    const admin = await userClient(family.adminEmail, family.adminPassword)
    const over = await admin.from('gift_budgets').insert({ family_id: family.familyId, name: 'One more' })
    expect(over.error?.code).toBe('54000')
    expect(over.error?.message).toBe('A household can have up to 20 gift budgets.')
  })

  it('caps gift budget people at 1,000 and gifts at 10,000 per household', async () => {
    const family = await createAdminFamily('limit-gift-rows')
    const svc = serviceClient()
    const { data: budget, error } = await svc
      .from('gift_budgets')
      .insert({ family_id: family.familyId, name: 'Christmas' })
      .select('id')
      .single()
    expect(error).toBeNull()
    const people = Array.from({ length: 1000 }, (_, i) => ({
      family_id: family.familyId,
      budget_id: budget!.id,
      name: `Person ${i + 1}`,
    }))
    const { data: inserted, error: peopleError } = await svc.from('gift_budget_people').insert(people).select('id')
    expect(peopleError).toBeNull()
    const admin = await userClient(family.adminEmail, family.adminPassword)
    const personOver = await admin
      .from('gift_budget_people')
      .insert({ family_id: family.familyId, budget_id: budget!.id, name: 'One more' })
    expect(personOver.error?.code).toBe('54000')
    expect(personOver.error?.message).toBe('A household can have up to 1,000 people on gift budgets.')

    const personId = inserted![0].id
    for (let start = 0; start < 10000; start += 2500) {
      const gifts = Array.from({ length: 2500 }, (_, i) => ({
        family_id: family.familyId,
        person_id: personId,
        name: `Gift ${start + i + 1}`,
      }))
      expect((await svc.from('gift_budget_items').insert(gifts)).error).toBeNull()
    }
    const giftOver = await admin
      .from('gift_budget_items')
      .insert({ family_id: family.familyId, person_id: personId, name: 'One more' })
    expect(giftOver.error?.code).toBe('54000')
    expect(giftOver.error?.message).toBe('A household can have up to 10,000 gifts.')

    // The app pages its reads: one request returns at most 1,000 rows, and the
    // first page's count says how many more to fetch.
    const firstPage = await admin
      .from('gift_budget_items')
      .select('id', { count: 'exact' })
      .order('id')
      .range(0, 999)
    expect(firstPage.data).toHaveLength(1000)
    expect(firstPage.count).toBe(10000)
    const lastPage = await admin.from('gift_budget_items').select('id').order('id').range(9000, 9999)
    expect(lastPage.data).toHaveLength(1000)
  })

  it('caps an Auto-bucket rule at 300 lines', async () => {
    const family = await createAdminFamily('limit-rule-lines')
    const svc = serviceClient()
    const bucketId = await insertBucket(svc, family.familyId, 'Groceries', null)
    const { data: rule, error } = await svc
      .from('auto_organizes')
      .insert({
        family_id: family.familyId,
        name: 'Payday',
        created_by_member_id: family.adminMemberId,
        auto_organize_type: 'manual',
      })
      .select('id')
      .single()
    expect(error).toBeNull()
    const lines = (count: number, start: number) =>
      Array.from({ length: count }, (_, i) => ({
        auto_organize_id: rule!.id,
        bucket_id: bucketId,
        amount: 1,
        sort_order: start + i,
      }))
    expect((await svc.from('auto_organize_lines').insert(lines(300, 0))).error).toBeNull()
    const over = await svc.from('auto_organize_lines').insert(lines(1, 300))
    expect(over.error?.code).toBe('54000')
    expect(over.error?.message).toBe('An Auto-bucket rule can have up to 300 buckets.')
  })

  it('caps a plan draft at 300 changes', async () => {
    const family = await createAdminFamily('limit-plan-draft')
    const svc = serviceClient()
    const { data: plan, error } = await svc.from('plans').insert({ family_id: family.familyId }).select('id').single()
    expect(error).toBeNull()
    // More lines than the plan RPCs allow, straight in, so the draft can exceed its cap.
    const { data: planLines, error: linesError } = await svc
      .from('plan_lines')
      .insert(
        names('Bill', 301).map((name, i) => ({
          family_id: family.familyId,
          plan_id: plan!.id,
          section: 'bills',
          name,
          unit: 'month',
          amount_cents: 0,
          sort_order: i,
        })),
      )
      .select('id')
    expect(linesError).toBeNull()
    const draftRows = (ids: { id: string }[]) =>
      ids.map(({ id }) => ({ line_id: id, family_id: family.familyId, plan_id: plan!.id, unit: 'month', amount_cents: 1 }))
    expect((await svc.from('plan_draft_lines').insert(draftRows(planLines!.slice(0, 300)))).error).toBeNull()
    const over = await svc.from('plan_draft_lines').insert(draftRows(planLines!.slice(300)))
    expect(over.error?.code).toBe('54000')
    expect(over.error?.message).toBe('A plan draft can have up to 300 changes.')
  })
})
