import { createClient } from '@supabase/supabase-js'
import { afterAll, describe, expect, it } from 'vitest'
import type { Database } from '@/types/database'
import { createAdminFamily, memberBalance, serviceClient, userClient, type Db } from './fixtures'
import { requireDbEnv } from './env'

// Migration 123: demo households for anonymous visitors (docs/DEMO.md).

// TEST-NET-3 addresses (RFC 5737), unique per visitor so the per-IP
// start_demo budget never bleeds between tests.
let ipCounter = Math.floor(Math.random() * 200)
function uniqueIp(): string {
  ipCounter += 1
  return `203.0.113.${(ipCounter % 254) + 1}`
}

type Visitor = { client: Db; userId: string }

const startedFamilies = new Set<string>()

async function visitor(ip = uniqueIp(), data?: Record<string, string>): Promise<Visitor> {
  const { url, anonKey } = requireDbEnv()
  const client = createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'cf-connecting-ip': ip } },
  })
  const { data: session, error } = await client.auth.signInAnonymously(data ? { options: { data } } : undefined)
  if (error) throw error
  return { client, userId: session.user!.id }
}

async function familyOf(userId: string): Promise<string | null> {
  const { data } = await serviceClient().from('family_members').select('family_id').eq('user_id', userId).maybeSingle()
  return data?.family_id ?? null
}

async function startDemo(v: Visitor): Promise<{ memberId: string; familyId: string }> {
  const { data, error } = await v.client.rpc('start_demo', { p_timezone: 'America/Denver' })
  if (error) throw error
  const familyId = (await familyOf(v.userId))!
  startedFamilies.add(familyId)
  return { memberId: data, familyId }
}

async function sum(table: 'buckets' | 'accounts', column: string, familyId: string, filter?: [string, string]) {
  let q = serviceClient().from(table).select(column).eq('family_id', familyId)
  if (filter) q = q.eq(filter[0], filter[1])
  const { data, error } = await q
  if (error) throw error
  return (data as unknown as Record<string, number>[]).reduce((s, r) => s + Number(r[column]), 0)
}

// Expire every demo these tests started and let the real cleanup remove them,
// so repeated local runs never fill the live-demo cap.
afterAll(async () => {
  const svc = serviceClient()
  const ids = [...startedFamilies]
  if (ids.length > 0) {
    await svc
      .from('families')
      .update({ demo_expires_at: new Date(Date.now() - 60_000).toISOString() })
      .in('id', ids)
  }
  await svc.rpc('cleanup_demo_households')
})

describe('demo households', () => {
  it('an anonymous session without a demo sees nothing', async () => {
    const v = await visitor()
    for (const table of ['families', 'family_members', 'buckets', 'accounts', 'transactions_client'] as const) {
      const { data, error } = await v.client.from(table).select('id')
      expect(error).toBeNull()
      expect(data).toEqual([])
    }
    const float = await v.client.rpc('get_float_balance')
    expect(float.data ?? 0).toBe(0)
  })

  it('builds a private household where the books balance and Payday fills the buckets', async () => {
    const v = await visitor()
    const { memberId, familyId } = await startDemo(v)

    // Idempotent: a second call returns the same member, no second household.
    const again = await v.client.rpc('start_demo')
    expect(again.data).toBe(memberId)

    const svc = serviceClient()
    const { data: family } = await svc
      .from('families')
      .select('name, timezone, demo_expires_at')
      .eq('id', familyId)
      .single()
    expect(family?.timezone).toBe('America/Denver')
    const expiresIn = new Date(family!.demo_expires_at!).getTime() - Date.now()
    expect(expiresIn).toBeGreaterThan(47 * 3600_000)
    expect(expiresIn).toBeLessThanOrEqual(48 * 3600_000)

    const { data: members } = await svc
      .from('family_members')
      .select('id, name, role, user_id, is_account_owner')
      .eq('family_id', familyId)
      .order('created_at')
    expect(members?.map((m) => [m.name, m.role])).toEqual([
      ['Jordan', 'admin'],
      ['Alex', 'member'],
      ['Sam', 'child'],
      ['Mia', 'child'],
    ])
    expect(members?.filter((m) => m.user_id !== null).map((m) => m.user_id)).toEqual([v.userId])

    // The visitor reads it through RLS like any admin.
    const { data: buckets } = await v.client.from('buckets').select('name')
    expect(buckets).toHaveLength(7)
    const { data: history } = await v.client.from('transactions_client').select('id')
    expect(history).toHaveLength(11)

    // Ledger identity: cash − cards = buckets + kids + Unbucketed.
    const cash = await sum('accounts', 'current_balance', familyId, ['account_type', 'manual'])
    const cards = await sum('accounts', 'current_balance', familyId, ['account_type', 'credit_card'])
    const allocated = await sum('buckets', 'allocated_amount', familyId)
    const kids = (
      await Promise.all(members!.filter((m) => m.role === 'child').map((m) => memberBalance(svc, m.id)))
    ).reduce((s, b) => s + b, 0)
    const float = (await v.client.rpc('get_float_balance')).data
    expect(float).toBe(3020)
    expect(cash - cards).toBe(allocated + kids + Number(float))

    // The aha moment: one tap on Payday fills every bucket from the Plan.
    const { data: payday } = await v.client.from('auto_organizes').select('id').eq('name', 'Payday').single()
    const run = await v.client.rpc('run_auto_organize', {
      p_auto_organize_id: payday!.id,
      p_trigger: 'manual',
      p_triggered_by_member_id: memberId,
    })
    expect(run.error).toBeNull()
    expect((await v.client.rpc('get_float_balance')).data).toBe(191)
  })

  it('scheduled runs leave a demo untouched on the day it was created', async () => {
    const v = await visitor()
    const { familyId } = await startDemo(v)
    const svc = serviceClient()
    // A fixed far-off day (a Friday) so other test files' rules aren't due.
    const asOf = '2031-01-31T05:00:00.000Z'
    const family = await svc
      .from('families')
      .update({ timezone: 'UTC', auto_organize_run_hour: 0, created_at: '2031-01-31T00:30:00.000Z' })
      .eq('id', familyId)
    expect(family.error).toBeNull()
    // Fun money runs weekly from its start date (Payday follows the Plan, so leave it).
    const rule = await svc
      .from('auto_organizes')
      .update({ start_date: '2031-01-31' })
      .eq('family_id', familyId)
      .eq('name', 'Fun money')
    expect(rule.error).toBeNull()
    const runs = async () =>
      (await svc.from('auto_organize_runs').select('id').eq('family_id', familyId)).data ?? []

    expect((await svc.rpc('run_due_auto_organizes', { p_as_of: asOf })).error).toBeNull()
    expect(await runs()).toHaveLength(0)

    // From the next day on, the schedule runs as usual.
    expect(
      (await svc.from('families').update({ created_at: '2031-01-30T12:00:00.000Z' }).eq('id', familyId)).error,
    ).toBeNull()
    expect((await svc.rpc('run_due_auto_organizes', { p_as_of: asOf })).error).toBeNull()
    expect(await runs()).toHaveLength(1)
  })

  it('keeps two visitors apart', async () => {
    const a = await visitor()
    const b = await visitor()
    await startDemo(a)
    await startDemo(b)

    const { data: aBuckets } = await a.client.from('buckets').select('id, family_id')
    const { data: bBuckets } = await b.client.from('buckets').select('id, family_id')
    expect(aBuckets).toHaveLength(7)
    expect(bBuckets).toHaveLength(7)
    expect(new Set(bBuckets!.map((r) => r.family_id)).size).toBe(1)
    expect(bBuckets!.some((r) => aBuckets!.some((x) => x.id === r.id))).toBe(false)

    const move = await b.client.rpc('move_money', {
      p_from_bucket_id: aBuckets![0]!.id,
      p_to_bucket_id: bBuckets![0]!.id,
      p_amount: 1,
    })
    expect(move.error).not.toBeNull()
  })

  it('refuses real accounts, with or without a household', async () => {
    const family = await createAdminFamily('demo-real')
    const admin = await userClient(family.adminEmail, family.adminPassword)
    const res = await admin.rpc('start_demo')
    expect(res.error?.code).toBe('42501')
    const { count } = await serviceClient()
      .from('family_members')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', family.adminUserId)
    expect(count).toBe(1)
  })

  it('never creates a real household from anonymous sign-up metadata', async () => {
    const v = await visitor(uniqueIp(), { bootstrap_family: 'true', family_name: 'Sneaky' })
    expect(await familyOf(v.userId)).toBeNull()
  })

  it('cannot extend its own expiry', async () => {
    const v = await visitor()
    const { familyId } = await startDemo(v)
    const upd = await v.client.from('families').update({ demo_expires_at: null }).eq('id', familyId)
    expect(upd.error).not.toBeNull()
    const { data } = await serviceClient().from('families').select('demo_expires_at').eq('id', familyId).single()
    expect(data?.demo_expires_at).not.toBeNull()
  })

  it('cannot add members or accounts directly (no pointing a member at someone else\'s login)', async () => {
    const v = await visitor()
    const { familyId } = await startDemo(v)
    // A real login with no household yet (e.g. Google/Apple before bootstrap).
    const { data: victim, error: createError } = await serviceClient().auth.admin.createUser({
      email: `demo-takeover-${crypto.randomUUID()}@example.test`,
      password: 'test-password-123',
      email_confirm: true,
    })
    if (createError) throw createError

    const member = await v.client.from('family_members').insert({
      family_id: familyId,
      user_id: victim.user.id,
      name: 'Victim',
      role: 'admin',
      pin_hash: 'not-a-real-bcrypt-hash',
      pin_set_at: new Date().toISOString(),
    })
    expect(member.error?.message).toMatch(/permission denied/i)
    expect(await familyOf(victim.user.id)).toBeNull()

    const account = await v.client.from('accounts').insert({
      family_id: familyId,
      account_name: 'Linked?',
      account_type: 'checking',
      current_balance: 1,
      source: 'simplefin',
    })
    expect(account.error?.message).toMatch(/permission denied/i)

    const rewrite = await v.client.from('accounts').update({ current_balance: 999999 }).eq('family_id', familyId)
    expect(rewrite.error?.message).toMatch(/permission denied/i)

    await serviceClient().auth.admin.deleteUser(victim.user.id)
  })

  it('caps a demo far below a real household', async () => {
    const v = await visitor()
    const { familyId, memberId } = await startDemo(v)

    const more = Array.from({ length: 43 }, (_, i) => ({ family_id: familyId, name: `Extra ${i}`, allocated_amount: 0 }))
    expect((await v.client.from('buckets').insert(more)).error).toBeNull() // 50
    const over = await v.client.from('buckets').insert({ family_id: familyId, name: 'One too many', allocated_amount: 0 })
    expect(over.error?.code).toBe('54000')
    expect(over.error?.message).toBe('The demo is full. Reset it to keep going.')

    // 11 seeded moves + 289 = 300 transactions, then the next is refused.
    const { data: two } = await v.client.from('buckets').select('id').limit(2)
    const [from, to] = two!.map((b) => b.id)
    for (let i = 0; i < 289; i += 1) {
      const r = await v.client.rpc('move_money', { p_from_bucket_id: null, p_to_bucket_id: i % 2 ? from! : to!, p_amount: 1 })
      expect(r.error).toBeNull()
    }
    const last = await v.client.rpc('move_money', { p_from_bucket_id: null, p_to_bucket_id: from!, p_amount: 1 })
    expect(last.error?.message).toBe('The demo is full. Reset it to keep going.')
    expect(memberId).toBeTruthy()
  }, 120_000)

  it('throttles new demos per network', async () => {
    const ip = uniqueIp()
    for (let i = 0; i < 6; i += 1) await startDemo(await visitor(ip))
    const seventh = await (await visitor(ip)).client.rpc('start_demo')
    expect(seventh.error?.message).toBe('Too many demos from this network. Try again in an hour.')
  }, 60_000)

  it('refuses new demos while 100 are live', async () => {
    const svc = serviceClient()
    const { count } = await svc
      .from('families')
      .select('id', { count: 'exact', head: true })
      .gt('demo_expires_at', new Date().toISOString())
    const fillers = Array.from({ length: Math.max(0, 100 - (count ?? 0)) }, () => ({
      name: 'Filler',
      join_code: crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase(),
      demo_expires_at: new Date(Date.now() + 3600_000).toISOString(),
    }))
    const { data: inserted, error } = await svc.from('families').insert(fillers).select('id')
    expect(error).toBeNull()
    try {
      const res = await (await visitor()).client.rpc('start_demo')
      expect(res.error?.message).toBe('The demo is busy right now. Try again later.')
    } finally {
      await svc.from('families').delete().in('id', inserted!.map((f) => f.id))
    }
  })

  it('reset deletes the household and the anonymous user, and never a real household', async () => {
    const v = await visitor()
    const { familyId } = await startDemo(v)
    expect((await v.client.rpc('end_demo')).error).toBeNull()
    const svc = serviceClient()
    expect((await svc.from('families').select('id').eq('id', familyId)).data).toEqual([])
    expect((await svc.auth.admin.getUserById(v.userId)).data.user).toBeNull()

    const family = await createAdminFamily('demo-reset-real')
    const admin = await userClient(family.adminEmail, family.adminPassword)
    expect((await admin.rpc('end_demo')).error?.code).toBe('42501')
    expect((await svc.from('families').select('id').eq('id', family.familyId)).data).toHaveLength(1)
  })

  it('cleanup removes expired demos and their users, and leaves live ones', async () => {
    const svc = serviceClient()
    const expired = await visitor()
    const live = await visitor()
    const orphan = await visitor() // signed in, never started; under an hour old
    const { familyId: expiredFamily } = await startDemo(expired)
    const { familyId: liveFamily } = await startDemo(live)
    await svc
      .from('families')
      .update({ demo_expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq('id', expiredFamily)

    expect((await svc.rpc('cleanup_demo_households')).error).toBeNull()

    expect((await svc.from('families').select('id').eq('id', expiredFamily)).data).toEqual([])
    expect((await svc.auth.admin.getUserById(expired.userId)).data.user).toBeNull()
    expect((await svc.from('families').select('id').eq('id', liveFamily)).data).toHaveLength(1)
    expect((await svc.auth.admin.getUserById(live.userId)).data.user).not.toBeNull()
    expect((await svc.auth.admin.getUserById(orphan.userId)).data.user).not.toBeNull()
  })

  it('cleanup is not callable by visitors', async () => {
    const v = await visitor()
    expect((await v.client.rpc('cleanup_demo_households')).error).not.toBeNull()
  })
})
