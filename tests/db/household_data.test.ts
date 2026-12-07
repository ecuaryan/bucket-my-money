import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import type { Database } from '@/types/database'
import {
  addMember,
  createAdminFamily,
  giveMoney,
  insertBucket,
  serviceClient,
  userClient,
  type Db,
} from './fixtures'
import { requireDbEnv } from './env'

// Migration 127: delete_household, leave_household, export_household_data
// (docs/DATA_RIGHTS.md).

function anonClient(): Db {
  const { url, anonKey } = requireDbEnv()
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

async function userExists(userId: string): Promise<boolean> {
  const { data } = await serviceClient().auth.admin.getUserById(userId)
  return Boolean(data?.user)
}

async function userIdOfMember(memberId: string): Promise<string> {
  const { data, error } = await serviceClient()
    .from('family_members')
    .select('user_id')
    .eq('id', memberId)
    .single()
  if (error) throw error
  return data.user_id!
}

async function rowCount(
  table: 'families' | 'family_members' | 'buckets' | 'accounts' | 'transactions' | 'simplefin_connections' | 'plaid_items',
  column: string,
  value: string,
): Promise<number> {
  const { count, error } = await serviceClient()
    .from(table)
    .select('*', { count: 'exact', head: true })
    .eq(column, value)
  if (error) throw error
  return count ?? 0
}

/** A household with a bucket, a manual source, a linked kid, bank credentials and history. */
async function household(label: string) {
  const family = await createAdminFamily(label)
  const svc = serviceClient()
  const owner = await userClient(family.adminEmail, family.adminPassword)
  const shared = await addMember(family.familyId, 'member', `Shared ${label}`)
  const coAdmin = await addMember(family.familyId, 'admin', `CoAdmin ${label}`)
  const kid = await addMember(family.familyId, 'child', `Kid ${label}`)

  const { error: sourceError } = await owner.rpc('add_manual_account', {
    p_label: 'Cash',
    p_amount: 500,
  })
  if (sourceError) throw sourceError
  await insertBucket(svc, family.familyId, `Groceries ${label}`, null, 100)
  await giveMoney(owner, { toMemberId: kid.memberId, amount: 20, note: 'allowance' })

  const { error: sfinError } = await svc.from('simplefin_connections').insert({
    family_id: family.familyId,
    access_url: 'https://user:secret@bridge.example/simplefin',
    status: 'active',
  })
  if (sfinError) throw sfinError
  const { error: plaidError } = await svc.from('plaid_items').insert({
    family_id: family.familyId,
    item_id: `item-${crypto.randomUUID().slice(0, 8)}`,
    access_token: 'access-sandbox-secret',
    institution_name: 'Test Bank',
    status: 'active',
  })
  if (plaidError) throw plaidError

  return { family, owner, shared, coAdmin, kid }
}

const nowSeconds = () => Math.floor(Date.now() / 1000)

describe('_signed_in_recently', () => {
  it('accepts a sign-in in the last 10 minutes and nothing older or malformed', async () => {
    const svc = serviceClient()
    const check = async (claims: unknown) => {
      const { data, error } = await svc.rpc('_signed_in_recently' as never, { p_claims: claims } as never)
      expect(error).toBeNull()
      return data as unknown as boolean
    }
    expect(await check({ amr: [{ method: 'password', timestamp: nowSeconds() - 60 }] })).toBe(true)
    // A stale password sign-in followed by a fresh PIN (magic link) sign-in.
    expect(
      await check({
        amr: [
          { method: 'password', timestamp: nowSeconds() - 86_400 },
          { method: 'otp', timestamp: nowSeconds() - 30 },
        ],
      }),
    ).toBe(true)
    expect(await check({ amr: [{ method: 'password', timestamp: nowSeconds() - 11 * 60 }] })).toBe(false)
    expect(await check({ amr: [{ method: 'password', timestamp: 'soon' }] })).toBe(false)
    expect(await check({ amr: 'password' })).toBe(false)
    expect(await check({})).toBe(false)
  })

  it('is not callable by clients, and neither is _delete_families', async () => {
    const family = await createAdminFamily('data-internal')
    const admin = await userClient(family.adminEmail, family.adminPassword)
    for (const client of [anonClient(), admin]) {
      const recent = await client.rpc('_signed_in_recently' as never, { p_claims: {} } as never)
      expect(recent.error).not.toBeNull()
      const del = await client.rpc('_delete_families' as never, { p_family_ids: [family.familyId] } as never)
      expect(del.error).not.toBeNull()
    }
    expect(await rowCount('families', 'id', family.familyId)).toBe(1)
  })
})

describe('export_household_data', () => {
  it('gives the admin their own household and nothing from another', async () => {
    const a = await household('export-a')
    const b = await household('export-b')

    const { data, error } = await a.owner.rpc('export_household_data')
    expect(error).toBeNull()
    const doc = data as Record<string, unknown> & {
      members: { id: string; name: string }[]
      buckets: { name: string }[]
      money_sources: Record<string, unknown>[]
      history: Record<string, unknown>[]
    }
    expect(doc.format).toBe('bucket-my-money-export')
    expect(doc.members.map((m) => m.name)).toContain('Kid export-a')
    expect(doc.members.map((m) => m.name)).not.toContain('Kid export-b')
    expect(doc.buckets.map((x) => x.name)).toContain('Groceries export-a')
    expect(doc.buckets.map((x) => x.name)).not.toContain('Groceries export-b')
    expect(doc.money_sources.length).toBeGreaterThan(0)
    expect(doc.history.length).toBeGreaterThan(0)

    // No secrets or other families' ids anywhere in the file.
    const text = JSON.stringify(doc)
    for (const secret of ['pin_hash', 'join_code', 'access_url', 'access_token', 'simplefin_connection_id', 'plaid_item_id', 'teller', 'user_id']) {
      expect(text, secret).not.toContain(secret)
    }
    expect(text).not.toContain(b.family.familyId)
    expect(text).not.toContain(b.family.adminMemberId)
  })

  it('lets a Shared member export, and refuses kids and anonymous callers', async () => {
    const h = await household('export-roles')
    const shared = await userClient(h.shared.email, h.shared.password)
    const sharedExport = await shared.rpc('export_household_data')
    expect(sharedExport.error).toBeNull()
    expect((sharedExport.data as { buckets: unknown[] }).buckets.length).toBeGreaterThan(0)

    const kid = await userClient(h.kid.email, h.kid.password)
    const kidExport = await kid.rpc('export_household_data')
    expect(kidExport.error?.code).toBe('42501')
    expect(kidExport.data).toBeNull()

    const anon = await anonClient().rpc('export_household_data')
    expect(anon.error).not.toBeNull()
  })
})

describe('delete_household', () => {
  it('only the account owner can delete; kids, Shared and co-admins cannot', async () => {
    const h = await household('delete-roles')
    for (const m of [h.kid, h.shared, h.coAdmin]) {
      const client = await userClient(m.email, m.password)
      const { error } = await client.rpc('delete_household')
      expect(error?.code, m.email).toBe('42501')
    }
    const anon = await anonClient().rpc('delete_household')
    expect(anon.error).not.toBeNull()
    expect(await rowCount('families', 'id', h.family.familyId)).toBe(1)
    expect(await rowCount('family_members', 'family_id', h.family.familyId)).toBe(4)
  })

  it('deletes every row, credential and login of the household and leaves another household alone', async () => {
    const a = await household('delete-a')
    const b = await household('delete-b')
    const aUsers = [
      a.family.adminUserId,
      await userIdOfMember(a.shared.memberId),
      await userIdOfMember(a.coAdmin.memberId),
      await userIdOfMember(a.kid.memberId),
    ]

    const { error } = await a.owner.rpc('delete_household')
    expect(error).toBeNull()

    for (const [table, column] of [
      ['families', 'id'],
      ['family_members', 'family_id'],
      ['buckets', 'family_id'],
      ['accounts', 'family_id'],
      ['transactions', 'family_id'],
      ['simplefin_connections', 'family_id'],
      ['plaid_items', 'family_id'],
    ] as const) {
      expect(await rowCount(table, column, a.family.familyId), table).toBe(0)
    }
    for (const id of aUsers) expect(await userExists(id)).toBe(false)

    // The other household is untouched.
    expect(await rowCount('family_members', 'family_id', b.family.familyId)).toBe(4)
    expect(await rowCount('simplefin_connections', 'family_id', b.family.familyId)).toBe(1)
    expect(await userExists(b.family.adminUserId)).toBe(true)
    expect(await userExists(await userIdOfMember(b.kid.memberId))).toBe(true)

    // The freed email can sign up again right away.
    const { error: signUpError } = await serviceClient().auth.admin.createUser({
      email: a.family.adminEmail,
      password: 'test-password-12xy',
      email_confirm: true,
    })
    expect(signUpError).toBeNull()
  })

  it('refuses a demo household (end_demo is its reset)', async () => {
    const family = await createAdminFamily('delete-demo')
    await serviceClient()
      .from('families')
      .update({ demo_expires_at: new Date(Date.now() + 3_600_000).toISOString() })
      .eq('id', family.familyId)
    const owner = await userClient(family.adminEmail, family.adminPassword)
    const { error } = await owner.rpc('delete_household')
    expect(error?.code).toBe('42501')
    await serviceClient().from('families').update({ demo_expires_at: null }).eq('id', family.familyId)
  })
})

describe('leave_household', () => {
  it('a Shared member leaves: their row and login go, the household and its history stay', async () => {
    const h = await household('leave-shared')
    const sharedUserId = await userIdOfMember(h.shared.memberId)
    const shared = await userClient(h.shared.email, h.shared.password)
    const { error } = await shared.rpc('leave_household')
    expect(error).toBeNull()

    expect(await rowCount('family_members', 'id', h.shared.memberId)).toBe(0)
    expect(await userExists(sharedUserId)).toBe(false)
    expect(await rowCount('families', 'id', h.family.familyId)).toBe(1)
    expect(await rowCount('family_members', 'family_id', h.family.familyId)).toBe(3)
    expect(await rowCount('transactions', 'family_id', h.family.familyId)).toBeGreaterThan(0)
    expect(await rowCount('simplefin_connections', 'family_id', h.family.familyId)).toBe(1)
  })

  it('moves a leaver’s own buckets and rules to the pool: no money moves and a pool rule line can’t block it', async () => {
    const h = await household('leave-owned')
    const svc = serviceClient()
    // An adult-owned bucket (older data / direct API) whose name the pool already uses.
    await insertBucket(svc, h.family.familyId, 'Vacation', null, 0)
    const owned = await insertBucket(svc, h.family.familyId, 'Vacation', h.shared.memberId, 75)
    const { data: poolRule, error: poolRuleError } = await svc
      .from('auto_organizes')
      .insert({ family_id: h.family.familyId, name: 'Payday', auto_organize_type: 'manual', auto_organize_kind: 'organize' })
      .select('id')
      .single()
    if (poolRuleError) throw poolRuleError
    // auto_organize_lines.bucket_id is ON DELETE RESTRICT.
    const { error: lineError } = await svc
      .from('auto_organize_lines')
      .insert({ auto_organize_id: poolRule.id, bucket_id: owned, amount: 10, sort_order: 0 })
    if (lineError) throw lineError
    const { data: ownRule, error: ownRuleError } = await svc
      .from('auto_organizes')
      .insert({
        family_id: h.family.familyId,
        name: 'Mine',
        auto_organize_type: 'manual',
        auto_organize_kind: 'organize',
        owner_member_id: h.shared.memberId,
      })
      .select('id')
      .single()
    if (ownRuleError) throw ownRuleError

    const before = await h.owner.rpc('get_float_balance')
    expect(before.error).toBeNull()

    const shared = await userClient(h.shared.email, h.shared.password)
    expect((await shared.rpc('leave_household')).error).toBeNull()

    const { data: bucket } = await svc.from('buckets').select('owner_member_id, name, allocated_amount').eq('id', owned).single()
    expect(bucket).toEqual({ owner_member_id: null, name: 'Vacation (Shared leave-owned)', allocated_amount: 75 })
    const { data: rule } = await svc.from('auto_organizes').select('owner_member_id, paused').eq('id', ownRule.id).single()
    expect(rule).toEqual({ owner_member_id: null, paused: true })
    // The household's own rule is left as it was.
    const { data: pool } = await svc.from('auto_organizes').select('paused').eq('id', poolRule.id).single()
    expect(pool?.paused).toBe(false)
    expect(await rowCount('family_members', 'id', h.shared.memberId)).toBe(0)

    const after = await h.owner.rpc('get_float_balance')
    expect(after.data).toBe(before.data)
  })

  it('a co-admin can leave; the account owner and kids cannot', async () => {
    const h = await household('leave-roles')
    const kid = await userClient(h.kid.email, h.kid.password)
    expect((await kid.rpc('leave_household')).error?.code).toBe('42501')
    expect((await h.owner.rpc('leave_household')).error?.code).toBe('42501')
    expect(await rowCount('family_members', 'family_id', h.family.familyId)).toBe(4)

    const coAdmin = await userClient(h.coAdmin.email, h.coAdmin.password)
    expect((await coAdmin.rpc('leave_household')).error).toBeNull()
    expect(await rowCount('family_members', 'id', h.coAdmin.memberId)).toBe(0)
  })
})
