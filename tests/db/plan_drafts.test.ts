import { describe, expect, it } from 'vitest'
import { addMember, createAdminFamily, insertBucket, serviceClient, userClient } from './fixtures'

// Migration 133 (docs/PLAN.md § Drafts). Adults (admin or shared) start, edit,
// apply and discard the household's one draft; nothing in it reaches the plan
// (or the linked Auto-bucket rule) until apply writes it all at once. Shared
// members still can't write the plan directly; children see none of it.

type Db = Awaited<ReturnType<typeof userClient>>

const PERMISSION_DENIED = /permission denied/

/** Admin + shared member; $120,000/yr salary, a 10% 401(k), $2,000/mo rent, a Groceries bucket at $800/mo. */
async function household(slug: string) {
  const family = await createAdminFamily(slug)
  const svc = serviceClient()
  const admin = await userClient(family.adminEmail, family.adminPassword)
  const partner = await addMember(family.familyId, 'member', 'Partner')
  const shared = await userClient(partner.email, partner.password)
  const groceries = await insertBucket(svc, family.familyId, 'Groceries', null)

  const add = async (args: Record<string, unknown>) => {
    const { data, error } = await admin.rpc('add_plan_line', args as never)
    expect(error).toBeNull()
    return data as string
  }
  const pay = await add({ p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  const k401 = await add({ p_section: 'withheld', p_name: 'Retirement', p_unit: 'percent', p_percent_bp: 1000 })
  const rent = await add({ p_section: 'bills', p_name: 'Rent', p_unit: 'month', p_amount_cents: 200_000 })
  const food = await add({ p_section: 'buckets', p_unit: 'month', p_amount_cents: 80_000, p_bucket_id: groceries })
  return { family, svc, admin, shared, partner, groceries, lines: { pay, k401, rent, food } }
}

async function setDraft(db: Db, lineId: string, unit: string, amount: number) {
  const args = unit === 'percent' ? { p_percent_bp: amount } : { p_amount_cents: amount }
  return db.rpc('set_plan_draft_amount', { p_line_id: lineId, p_unit: unit, ...args } as never)
}

async function draftRows(db: Db) {
  const { data, error } = await db
    .from('plan_draft_lines')
    .select('line_id, unit, amount_cents, percent_bp')
    .order('line_id')
  expect(error).toBeNull()
  return data ?? []
}

async function draftOpen(db: Db): Promise<boolean> {
  const { data, error } = await db.from('plans').select('draft_started_at').single()
  expect(error).toBeNull()
  return data?.draft_started_at !== null
}

async function planLine(db: Db, id: string) {
  const { data, error } = await db.from('plan_lines').select('unit, amount_cents, percent_bp').eq('id', id).single()
  expect(error).toBeNull()
  return data
}

type Change = {
  line_id: string
  plan_unit: string
  plan_amount_cents: number | null
  plan_percent_bp: number | null
  draft_unit: string
  draft_amount_cents: number | null
  draft_percent_bp: number | null
}

/** The changes a review sheet would show right now (what the client sends). */
async function shownChanges(db: Db): Promise<Change[]> {
  const rows = await draftRows(db)
  const changes: Change[] = []
  for (const row of rows) {
    const plan = await planLine(db, row.line_id)
    changes.push({
      line_id: row.line_id,
      plan_unit: plan.unit,
      plan_amount_cents: plan.amount_cents,
      plan_percent_bp: plan.percent_bp,
      draft_unit: row.unit,
      draft_amount_cents: row.amount_cents,
      draft_percent_bp: row.percent_bp,
    })
  }
  return changes
}

async function apply(db: Db, changes: Change[]) {
  return db.rpc('apply_plan_draft', { p_changes: changes } as never)
}

describe('plan drafts: who', () => {
  it('lets a shared member start, edit, apply and discard a draft, but still not write the plan', async () => {
    const { shared, admin, lines } = await household('draft-shared')
    expect((await shared.rpc('start_plan_draft')).error).toBeNull()
    expect(await draftOpen(admin)).toBe(true)

    expect((await setDraft(shared, lines.food, 'month', 90_000)).error).toBeNull()
    expect(await draftRows(admin)).toEqual([{ line_id: lines.food, unit: 'month', amount_cents: 90_000, percent_bp: null }])
    // the plan itself is untouched
    expect((await planLine(admin, lines.food)).amount_cents).toBe(80_000)

    expect((await apply(shared, await shownChanges(shared))).error).toBeNull()
    expect((await planLine(admin, lines.food)).amount_cents).toBe(90_000)
    expect(await draftOpen(admin)).toBe(false)
    expect(await draftRows(admin)).toEqual([])

    expect((await setDraft(shared, lines.rent, 'month', 210_000)).error).toBeNull()
    expect((await shared.rpc('discard_plan_draft')).error).toBeNull()
    expect(await draftOpen(admin)).toBe(false)
    expect((await planLine(admin, lines.rent)).amount_cents).toBe(200_000)

    // direct plan writes stay admin-only
    const direct = await shared.rpc('set_plan_line_amount', {
      p_line_id: lines.rent,
      p_unit: 'month',
      p_amount_cents: 1,
    } as never)
    expect(direct.error?.message).toMatch(/only admins/)
  })

  it('keeps children and other households out of drafts entirely', async () => {
    const { family, admin, lines } = await household('draft-child')
    expect((await setDraft(admin, lines.rent, 'month', 210_000)).error).toBeNull()
    const kidMember = await addMember(family.familyId, 'child', 'Kid')
    const kid = await userClient(kidMember.email, kidMember.password)
    const other = await createAdminFamily('draft-child-other')
    const outsider = await userClient(other.adminEmail, other.adminPassword)

    expect((await kid.from('plan_draft_lines').select('line_id')).data).toEqual([])
    expect((await outsider.from('plan_draft_lines').select('line_id')).data).toEqual([])
    for (const rpc of ['start_plan_draft', 'discard_plan_draft'] as const) {
      expect((await kid.rpc(rpc)).error?.message).toMatch(/only adults/)
    }
    expect((await setDraft(kid, lines.rent, 'month', 1)).error?.message).toMatch(/only adults/)
    expect((await apply(kid, [])).error?.message).toMatch(/only adults/)
    // another household's line looks missing
    expect((await setDraft(outsider, lines.rent, 'month', 1)).error?.message).toMatch(/line not found/)
    expect((await draftRows(admin)).map((r) => r.amount_cents)).toEqual([210_000])
  })

  it('takes no direct writes to draft rows, even from adults', async () => {
    const { family, admin, lines } = await household('draft-direct')
    const insert = await admin.from('plan_draft_lines').insert({
      line_id: lines.rent,
      family_id: family.familyId,
      plan_id: (await admin.from('plans').select('id').single()).data!.id,
      unit: 'month',
      amount_cents: 1,
    })
    expect(insert.error?.message).toMatch(PERMISSION_DENIED)
  })
})

describe('plan drafts: editing', () => {
  it('opens a draft on the first number, and takes a line out when it’s typed back to the plan’s number', async () => {
    const { admin, lines } = await household('draft-equal')
    expect(await draftOpen(admin)).toBe(false)
    expect((await setDraft(admin, lines.rent, 'month', 210_000)).error).toBeNull()
    expect(await draftOpen(admin)).toBe(true)

    // $24,000 a year is the plan's $2,000 a month: not a change
    expect((await setDraft(admin, lines.rent, 'year', 2_400_000)).error).toBeNull()
    expect(await draftRows(admin)).toEqual([])
    expect(await draftOpen(admin)).toBe(true) // still open, with no changes
  })

  it('validates like the plan: no % income, amounts in range', async () => {
    const { admin, lines } = await household('draft-validate')
    expect((await setDraft(admin, lines.pay, 'percent', 1000)).error?.message).toMatch(/income cannot be a percentage/)
    expect((await setDraft(admin, lines.rent, 'month', -1)).error?.message).toMatch(/amount out of range/)
    expect((await setDraft(admin, lines.k401, 'percent', 10_001)).error?.message).toMatch(/percent must be/)
    expect((await setDraft(admin, lines.rent, 'nightly', 1)).error?.message).toMatch(/invalid unit/)
    expect(await draftRows(admin)).toEqual([])
  })

  it('drops a deleted line’s draft change with it', async () => {
    const { admin, lines } = await household('draft-delete')
    expect((await setDraft(admin, lines.rent, 'month', 210_000)).error).toBeNull()
    expect((await admin.rpc('delete_plan_line', { p_line_id: lines.rent } as never)).error).toBeNull()
    expect(await draftRows(admin)).toEqual([])
  })

  it('start is a no-op on an open draft; discard leaves the plan alone', async () => {
    const { admin, lines } = await household('draft-start')
    expect((await setDraft(admin, lines.rent, 'month', 210_000)).error).toBeNull()
    expect((await admin.rpc('start_plan_draft')).error).toBeNull()
    expect(await draftRows(admin)).toHaveLength(1)
    expect((await admin.rpc('discard_plan_draft')).error).toBeNull()
    expect(await draftRows(admin)).toEqual([])
    expect((await planLine(admin, lines.rent)).amount_cents).toBe(200_000)
  })
})

describe('plan drafts: apply', () => {
  it('writes every change at once, unit switches included', async () => {
    const { admin, lines } = await household('draft-apply')
    expect((await setDraft(admin, lines.pay, 'year', 13_000_000)).error).toBeNull()
    expect((await setDraft(admin, lines.rent, 'percent', 2000)).error).toBeNull()
    expect((await apply(admin, await shownChanges(admin))).error).toBeNull()
    expect(await planLine(admin, lines.pay)).toEqual({ unit: 'year', amount_cents: 13_000_000, percent_bp: null })
    expect(await planLine(admin, lines.rent)).toEqual({ unit: 'percent', amount_cents: null, percent_bp: 2000 })
  })

  it('writes nothing when the draft moved since it was shown', async () => {
    const { admin, shared, lines } = await household('draft-stale')
    expect((await setDraft(admin, lines.rent, 'month', 210_000)).error).toBeNull()
    const shown = await shownChanges(admin)

    // the other phone types meanwhile
    expect((await setDraft(shared, lines.food, 'month', 70_000)).error).toBeNull()
    const stale = await apply(admin, shown)
    expect(stale.error?.code).toBe('40001')
    expect((await planLine(admin, lines.rent)).amount_cents).toBe(200_000)
    expect(await draftRows(admin)).toHaveLength(2)

    // a changed draft number is stale too
    const changedNumber = (await shownChanges(admin)).map((c) => ({ ...c, draft_amount_cents: 1 }))
    expect((await apply(admin, changedNumber)).error?.code).toBe('40001')

    // so is a plan number that moved under the draft
    const before = await shownChanges(admin)
    const svc = serviceClient()
    expect((await svc.from('plan_lines').update({ amount_cents: 199_000 }).eq('id', lines.rent)).error).toBeNull()
    expect((await apply(admin, before)).error?.code).toBe('40001')

    // and an apply with no draft open
    expect((await admin.rpc('discard_plan_draft')).error).toBeNull()
    expect((await apply(admin, [])).error?.code).toBe('40001')

    // what's shown now applies
    expect((await setDraft(admin, lines.rent, 'month', 210_000)).error).toBeNull()
    expect((await apply(admin, await shownChanges(admin))).error).toBeNull()
    expect((await planLine(admin, lines.rent)).amount_cents).toBe(210_000)
  })

  it('ignores a drafted number the plan has since caught up with', async () => {
    const { admin, svc, lines } = await household('draft-caught-up')
    expect((await setDraft(admin, lines.rent, 'month', 210_000)).error).toBeNull()
    expect((await svc.from('plan_lines').update({ amount_cents: 210_000 }).eq('id', lines.rent)).error).toBeNull()
    // the sheet shows no changes, so it sends none: that's what's true
    expect((await apply(admin, [])).error).toBeNull()
    expect(await draftOpen(admin)).toBe(false)
  })

  it('keeps the plan’s numbers still while a draft is open', async () => {
    const { admin, lines } = await household('draft-guard')
    expect((await admin.rpc('start_plan_draft')).error).toBeNull()
    const write = () =>
      admin.rpc('set_plan_line_amount', { p_line_id: lines.rent, p_unit: 'month', p_amount_cents: 1 } as never)
    const blocked = await write()
    expect(blocked.error?.code).toBe('55000')
    expect((await planLine(admin, lines.rent)).amount_cents).toBe(200_000)
    expect((await admin.rpc('discard_plan_draft')).error).toBeNull()
    expect((await write()).error).toBeNull()
    expect((await planLine(admin, lines.rent)).amount_cents).toBe(1)
  })

  it('rejects a malformed change list', async () => {
    const { admin } = await household('draft-malformed')
    expect((await admin.rpc('start_plan_draft')).error).toBeNull()
    const bad = await admin.rpc('apply_plan_draft', { p_changes: { line_id: 'x' } } as never)
    expect(bad.error?.message).toMatch(/changes must be a list/)
  })

  it('moves a linked Auto-bucket rule only when applied', async () => {
    const { family, admin, svc, groceries, lines } = await household('draft-linked')
    const { data: rule, error } = await svc
      .from('auto_organizes')
      .insert({
        family_id: family.familyId,
        name: 'Payday',
        created_by_member_id: family.adminMemberId,
        auto_organize_type: 'monthly',
        days_of_month: [1],
      } as never)
      .select('id')
      .single()
    expect(error).toBeNull()
    expect((await admin.rpc('link_plan_rule', { p_auto_organize_id: rule!.id } as never)).error).toBeNull()

    const ruleAmount = async () => {
      const { data } = await svc
        .from('auto_organize_lines')
        .select('amount')
        .eq('auto_organize_id', rule!.id)
        .eq('bucket_id', groceries)
        .single()
      return Number(data?.amount)
    }
    expect(await ruleAmount()).toBe(800)

    expect((await setDraft(admin, lines.food, 'month', 95_000)).error).toBeNull()
    expect(await ruleAmount()).toBe(800)

    expect((await apply(admin, await shownChanges(admin))).error).toBeNull()
    expect(await ruleAmount()).toBe(950)
  })
})

describe('plan drafts: export', () => {
  it('includes an open draft in the household export', async () => {
    const { admin, lines } = await household('draft-export')
    expect((await setDraft(admin, lines.rent, 'month', 210_000)).error).toBeNull()
    const { data, error } = await admin.rpc('export_household_data')
    expect(error).toBeNull()
    const plan = (data as { plan: { draft_started_at: string | null; draft_lines: unknown[] } }).plan
    expect(plan.draft_started_at).not.toBeNull()
    expect(plan.draft_lines).toEqual([
      expect.objectContaining({ line_id: lines.rent, unit: 'month', amount_cents: 210_000 }),
    ])
  })
})
