import { describe, expect, it } from 'vitest'
import {
  addMember,
  createAdminFamily,
  insertBucket,
  moveMoney,
  giveMoney,
  returnFromChild,
  serviceClient,
  setBucketAllocation,
  updateTransactionNote,
  userClient,
  TRANSACTIONS_CLIENT,
} from './fixtures'

/**
 * Adults can no longer move money into a kid's bucket (migration 129), but
 * History still holds such rows from before; insert one as it was recorded.
 */
async function insertLegacyAdultMoveToKid(
  svc: ReturnType<typeof serviceClient>,
  args: {
    familyId: string
    memberId: string
    fromBucketId: string
    toBucketId: string
    amount: number
  },
): Promise<string> {
  const { data, error } = await svc
    .from('transactions')
    .insert({
      family_id: args.familyId,
      type: 'bucket_move',
      amount: args.amount,
      from_bucket_id: args.fromBucketId,
      to_bucket_id: args.toBucketId,
      from_member_id: args.memberId,
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}


describe('RLS: transaction history visibility', () => {
  it('member sees bucket_move between family-pool buckets', async () => {
    const family = await createAdminFamily('tx-member-pool')
    const member = await addMember(family.familyId, 'member', 'Jamie')
    const svc = serviceClient()
    const fromId = await insertBucket(svc, family.familyId, 'Groceries', null)
    const toId = await insertBucket(svc, family.familyId, 'Gas', null)
    await setBucketAllocation(svc, fromId, 100)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const txId = await moveMoney(admin, {
      fromBucketId: fromId,
      toBucketId: toId,
      amount: 15,
    })

    const memberClient = await userClient(member.email, member.password)
    const { data, error } = await memberClient
      .from(TRANSACTIONS_CLIENT)
      .select('id')
      .eq('id', txId)

    expect(error).toBeNull()
    expect(data?.map((r) => r.id)).toEqual([txId])
  })

  it('member does not see bucket_move involving only a child bucket', async () => {
    const family = await createAdminFamily('tx-member-child-hide')
    const member = await addMember(family.familyId, 'member', 'Jamie')
    const child = await addMember(family.familyId, 'child', 'Alex')
    const svc = serviceClient()
    const poolId = await insertBucket(svc, family.familyId, 'Family pool', null)
    const childBucketId = await insertBucket(
      svc,
      family.familyId,
      'Alex allowance',
      child.memberId,
    )
    const txId = await insertLegacyAdultMoveToKid(svc, {
      familyId: family.familyId,
      memberId: family.adminMemberId,
      fromBucketId: poolId,
      toBucketId: childBucketId,
      amount: 25,
    })

    const memberClient = await userClient(member.email, member.password)
    const { data, error } = await memberClient
      .from(TRANSACTIONS_CLIENT)
      .select('id')
      .eq('id', txId)

    expect(error).toBeNull()
    expect(data).toEqual([])
  })

  it('child sees bucket_move on their own bucket', async () => {
    const family = await createAdminFamily('tx-child-own')
    const child = await addMember(family.familyId, 'child', 'Alex')
    const svc = serviceClient()
    const poolId = await insertBucket(svc, family.familyId, 'Family pool', null)
    const childBucketId = await insertBucket(
      svc,
      family.familyId,
      'Alex spending',
      child.memberId,
    )
    const txId = await insertLegacyAdultMoveToKid(svc, {
      familyId: family.familyId,
      memberId: family.adminMemberId,
      fromBucketId: poolId,
      toBucketId: childBucketId,
      amount: 10,
    })

    const childClient = await userClient(child.email, child.password)
    const { data, error } = await childClient
      .from(TRANSACTIONS_CLIENT)
      .select('id')
      .eq('id', txId)

    expect(error).toBeNull()
    expect(data?.map((r) => r.id)).toEqual([txId])
  })

  it('child does not see bucket_move between family-pool buckets only', async () => {
    const family = await createAdminFamily('tx-child-pool-hide')
    const child = await addMember(family.familyId, 'child', 'Alex')
    const svc = serviceClient()
    const fromId = await insertBucket(svc, family.familyId, 'Groceries', null)
    const toId = await insertBucket(svc, family.familyId, 'Gas', null)
    await setBucketAllocation(svc, fromId, 80)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const txId = await moveMoney(admin, {
      fromBucketId: fromId,
      toBucketId: toId,
      amount: 5,
    })

    const childClient = await userClient(child.email, child.password)
    const { data, error } = await childClient
      .from(TRANSACTIONS_CLIENT)
      .select('id')
      .eq('id', txId)

    expect(error).toBeNull()
    expect(data).toEqual([])
  })

  it('member sees admin send to child', async () => {
    const family = await createAdminFamily('tx-member-admin-send')
    const member = await addMember(family.familyId, 'member', 'Jamie')
    const child = await addMember(family.familyId, 'child', 'Alex')
    const svc = serviceClient()

    await svc.from('accounts').insert({
      family_id: family.familyId,
      owner_member_id: null,
      teller_account_id: `test-${crypto.randomUUID()}`,
      account_type: 'checking',
      current_balance: 100,
    })

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const txId = await giveMoney(admin, {
      toMemberId: child.memberId,
      amount: 30,
      note: 'allowance',
    })

    const memberClient = await userClient(member.email, member.password)
    const { data, error } = await memberClient
      .from(TRANSACTIONS_CLIENT)
      .select('id, type, from_member_id, to_member_id')
      .eq('id', txId)
      .single()

    expect(error).toBeNull()
    expect(data).toMatchObject({
      id: txId,
      type: 'give',
      from_member_id: family.adminMemberId,
      to_member_id: child.memberId,
    })
  })

  it('admin sees an older adult-initiated move to a child bucket', async () => {
    const family = await createAdminFamily('tx-admin-fund-child')
    const child = await addMember(family.familyId, 'child', 'Alex')
    const svc = serviceClient()
    const poolId = await insertBucket(svc, family.familyId, 'Pool', null)
    const childBucketId = await insertBucket(
      svc,
      family.familyId,
      'Alex',
      child.memberId,
    )
    const txId = await insertLegacyAdultMoveToKid(svc, {
      familyId: family.familyId,
      memberId: family.adminMemberId,
      fromBucketId: poolId,
      toBucketId: childBucketId,
      amount: 12,
    })

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const { data, error } = await admin
      .from(TRANSACTIONS_CLIENT)
      .select('id')
      .eq('id', txId)

    expect(error).toBeNull()
    expect(data?.map((r) => r.id)).toEqual([txId])
  })

  it('admin does not see child internal bucket_move from unallocated', async () => {
    const family = await createAdminFamily('tx-admin-hide-child-move')
    const child = await addMember(family.familyId, 'child', 'Alex')
    const svc = serviceClient()
    await svc.from('accounts').insert({
      family_id: family.familyId,
      owner_member_id: null,
      teller_account_id: `test-${crypto.randomUUID()}`,
      account_type: 'checking',
      current_balance: 100,
    })
    const childBucketId = await insertBucket(
      svc,
      family.familyId,
      'Spending',
      child.memberId,
    )

    const admin = await userClient(family.adminEmail, family.adminPassword)
    await giveMoney(admin, { toMemberId: child.memberId, amount: 20 })

    const childClient = await userClient(child.email, child.password)
    const txId = await moveMoney(childClient, {
      fromBucketId: null,
      toBucketId: childBucketId,
      amount: 8,
    })

    const { data, error } = await admin
      .from(TRANSACTIONS_CLIENT)
      .select('id')
      .eq('id', txId)

    expect(error).toBeNull()
    expect(data).toEqual([])
  })

  it('admin still sees child send to another member', async () => {
    const family = await createAdminFamily('tx-admin-child-send')
    const member = await addMember(family.familyId, 'member', 'Jamie')
    const child = await addMember(family.familyId, 'child', 'Alex')
    await serviceClient().from('accounts').insert({
      family_id: family.familyId,
      owner_member_id: null,
      teller_account_id: `test-${crypto.randomUUID()}`,
      account_type: 'checking',
      current_balance: 100,
    })

    const admin = await userClient(family.adminEmail, family.adminPassword)
    await giveMoney(admin, { toMemberId: child.memberId, amount: 25 })

    const childClient = await userClient(child.email, child.password)
    const txId = await giveMoney(childClient, {
      toMemberId: member.memberId,
      amount: 10,
    })

    const { data, error } = await admin
      .from(TRANSACTIONS_CLIENT)
      .select('id, type')
      .eq('id', txId)
      .single()

    expect(error).toBeNull()
    expect(data).toMatchObject({ id: txId, type: 'give' })
  })

  it('member does not see a child bucket_move after the child deletes the bucket', async () => {
    // Regression: from_bucket_id / to_bucket_id are ON DELETE SET NULL, so a kid
    // move's bucket FKs go null when the bucket is deleted. The member branch must
    // still hide it via from_member_id, not rely on the (now null) bucket columns.
    const family = await createAdminFamily('tx-member-deleted-child-bucket')
    const member = await addMember(family.familyId, 'member', 'Jamie')
    const child = await addMember(family.familyId, 'child', 'Alex')
    const svc = serviceClient()
    const childBucketId = await insertBucket(
      svc,
      family.familyId,
      'Alex spending',
      child.memberId,
    )

    const childClient = await userClient(child.email, child.password)
    // Kid set-aside into their own bucket (Float -> bucket is allowed for all roles).
    const moveTxId = await moveMoney(childClient, {
      fromBucketId: null,
      toBucketId: childBucketId,
      amount: 8,
    })

    const { error: delError } = await childClient.rpc('delete_bucket', {
      p_bucket_id: childBucketId,
    })
    expect(delError).toBeNull()

    // The move now has both bucket FKs null, but from_member_id is still the kid.
    const { data: tx } = await svc
      .from('transactions')
      .select('from_bucket_id, to_bucket_id, from_member_id')
      .eq('id', moveTxId)
      .single()
    expect(tx?.to_bucket_id).toBeNull()
    expect(tx?.from_member_id).toBe(child.memberId)

    // Member must NOT see it (the leak), matching the admin (control)…
    const memberClient = await userClient(member.email, member.password)
    const { data: memberRows, error: memberErr } = await memberClient
      .from(TRANSACTIONS_CLIENT)
      .select('id')
      .eq('id', moveTxId)
    expect(memberErr).toBeNull()
    expect(memberRows).toEqual([])

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const { data: adminRows } = await admin
      .from(TRANSACTIONS_CLIENT)
      .select('id')
      .eq('id', moveTxId)
    expect(adminRows).toEqual([])

    // …while the kid still sees their own move in History.
    const { data: childRows } = await childClient
      .from(TRANSACTIONS_CLIENT)
      .select('id')
      .eq('id', moveTxId)
    expect(childRows?.map((r) => r.id)).toEqual([moveTxId])
  })
})

describe('update_transaction_note', () => {
  it('viewer can add and edit a note on a visible send', async () => {
    const family = await createAdminFamily('tx-note-send')
    const child = await addMember(family.familyId, 'child', 'Alex')
    await serviceClient().from('accounts').insert({
      family_id: family.familyId,
      owner_member_id: null,
      teller_account_id: `test-${crypto.randomUUID()}`,
      account_type: 'checking',
      current_balance: 100,
    })

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const txId = await giveMoney(admin, {
      toMemberId: child.memberId,
      amount: 15,
    })

    const childClient = await userClient(child.email, child.password)
    await updateTransactionNote(childClient, {
      transactionId: txId,
      note: 'Birthday money',
    })

    const { data: afterAdd, error: addError } = await childClient
      .from(TRANSACTIONS_CLIENT)
      .select('note')
      .eq('id', txId)
      .single()
    expect(addError).toBeNull()
    expect(afterAdd?.note).toBe('Birthday money')

    await updateTransactionNote(childClient, {
      transactionId: txId,
      note: 'Updated',
    })

    const { data: afterEdit, error: editError } = await childClient
      .from(TRANSACTIONS_CLIENT)
      .select('note')
      .eq('id', txId)
      .single()
    expect(editError).toBeNull()
    expect(afterEdit?.note).toBe('Updated')
  })

  it('viewer can clear a note', async () => {
    const family = await createAdminFamily('tx-note-clear')
    const svc = serviceClient()
    const fromId = await insertBucket(svc, family.familyId, 'A', null)
    const toId = await insertBucket(svc, family.familyId, 'B', null)
    await setBucketAllocation(svc, fromId, 50)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const txId = await moveMoney(admin, {
      fromBucketId: fromId,
      toBucketId: toId,
      amount: 5,
      note: 'temp',
    })

    await updateTransactionNote(admin, { transactionId: txId, note: null })

    const { data, error } = await admin
      .from(TRANSACTIONS_CLIENT)
      .select('note')
      .eq('id', txId)
      .single()
    expect(error).toBeNull()
    expect(data?.note).toBeNull()
  })

  it('rejects note longer than 280 characters', async () => {
    const family = await createAdminFamily('tx-note-long')
    const svc = serviceClient()
    const fromId = await insertBucket(svc, family.familyId, 'A', null)
    const toId = await insertBucket(svc, family.familyId, 'B', null)
    await setBucketAllocation(svc, fromId, 40)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const txId = await moveMoney(admin, {
      fromBucketId: fromId,
      toBucketId: toId,
      amount: 4,
    })

    await expect(
      updateTransactionNote(admin, {
        transactionId: txId,
        note: 'x'.repeat(281),
      }),
    ).rejects.toThrow(/note too long/i)
  })

  it('member cannot update note on child-only bucket move', async () => {
    const family = await createAdminFamily('tx-note-hide')
    const member = await addMember(family.familyId, 'member', 'Jamie')
    const child = await addMember(family.familyId, 'child', 'Alex')
    const svc = serviceClient()
    const poolId = await insertBucket(svc, family.familyId, 'Pool', null)
    const childBucketId = await insertBucket(
      svc,
      family.familyId,
      'Alex',
      child.memberId,
    )
    const txId = await insertLegacyAdultMoveToKid(svc, {
      familyId: family.familyId,
      memberId: family.adminMemberId,
      fromBucketId: poolId,
      toBucketId: childBucketId,
      amount: 10,
    })

    const memberClient = await userClient(member.email, member.password)
    await expect(
      updateTransactionNote(memberClient, {
        transactionId: txId,
        note: 'nope',
      }),
    ).rejects.toThrow(/transaction not found/i)
  })

  it('admin can read transactions_client with History embed select', async () => {
    const family = await createAdminFamily('tx-client-history-select')
    const child = await addMember(family.familyId, 'child', 'Alex')
    const svc = serviceClient()
    await svc.from('accounts').insert({
      family_id: family.familyId,
      owner_member_id: null,
      teller_account_id: `test-${crypto.randomUUID()}`,
      account_type: 'checking',
      current_balance: 200,
    })

    const admin = await userClient(family.adminEmail, family.adminPassword)
    await giveMoney(admin, { toMemberId: child.memberId, amount: 50 })
    await returnFromChild(admin, { fromChildId: child.memberId, amount: 20 })

    const historySelect =
      '*, from_bucket:buckets!from_bucket_id(name), to_bucket:buckets!to_bucket_id(name), from_member:family_members!from_member_id(name), to_member:family_members!to_member_id(name)'

    const { data, error } = await admin
      .from(TRANSACTIONS_CLIENT)
      .select(historySelect)
      .order('created_at', { ascending: false })

    expect(error).toBeNull()
    expect(data?.length).toBeGreaterThanOrEqual(2)
    const take = data?.find(
      (row) =>
        row.initiated_by_member_id === family.adminMemberId &&
        row.from_member_id === child.memberId,
    )
    expect(take?.initiated_by_member_name).toBeTruthy()
  })

  it('child can read initiated_by on their own give and take rows', async () => {
    const family = await createAdminFamily('tx-child-send-actor')
    const child = await addMember(family.familyId, 'child', 'J')
    const svc = serviceClient()
    await svc.from('accounts').insert({
      family_id: family.familyId,
      owner_member_id: null,
      teller_account_id: `test-${crypto.randomUUID()}`,
      account_type: 'checking',
      current_balance: 20_000,
    })

    const admin = await userClient(family.adminEmail, family.adminPassword)
    await giveMoney(admin, { toMemberId: child.memberId, amount: 50 })
    await returnFromChild(admin, { fromChildId: child.memberId, amount: 20 })

    const childClient = await userClient(child.email, child.password)
    const { data, error } = await childClient
      .from(TRANSACTIONS_CLIENT)
      .select(
        'type, from_member_id, to_member_id, from_member_name, to_member_name, initiated_by_member_id, initiated_by_member_name',
      )
      .order('created_at', { ascending: false })

    expect(error).toBeNull()
    expect(data?.length).toBe(2)

    const give = data?.find((row) => row.to_member_id === child.memberId)
    expect(give?.from_member_name).toBeTruthy()
    expect(give?.initiated_by_member_id).toBeNull()

    const take = data?.find((row) => row.from_member_id === child.memberId)
    expect(take?.initiated_by_member_id).toBe(family.adminMemberId)
    expect(take?.initiated_by_member_name).toBeTruthy()
  })
})

describe('History visibility: set-based policy (migration 127)', () => {
  it('matches transaction_visible_to_caller for every role, and the count matches the rows', async () => {
    const family = await createAdminFamily('tx-set-based')
    const other = await createAdminFamily('tx-set-based-other')
    const member = await addMember(family.familyId, 'member', 'Jamie')
    const kidA = await addMember(family.familyId, 'child', 'Alex')
    const kidB = await addMember(family.familyId, 'child', 'Blair')
    const svc = serviceClient()
    const pool = await insertBucket(svc, family.familyId, 'Pool', null)
    const memberBucket = await insertBucket(svc, family.familyId, 'Jamie fun', member.memberId)
    const a1 = await insertBucket(svc, family.familyId, 'Alex 1', kidA.memberId)
    const a2 = await insertBucket(svc, family.familyId, 'Alex 2', kidA.memberId)
    const aGone = await insertBucket(svc, family.familyId, 'Alex gone', kidA.memberId)
    const b1 = await insertBucket(svc, family.familyId, 'Blair 1', kidB.memberId)
    const otherPool = await insertBucket(svc, other.familyId, 'Pool', null)

    const move = (from: string | null, to: string | null, by: string | null = null) => ({
      family_id: family.familyId,
      type: 'bucket_move',
      amount: 1,
      from_bucket_id: from,
      to_bucket_id: to,
      from_member_id: by,
    })
    const give = (from: string, to: string) => ({
      family_id: family.familyId,
      type: 'give',
      amount: 1,
      from_member_id: from,
      to_member_id: to,
    })
    const { error: insertError } = await svc.from('transactions').insert([
      move(pool, pool, family.adminMemberId),
      move(pool, memberBucket, family.adminMemberId),
      move(memberBucket, null, member.memberId),
      move(pool, a1, family.adminMemberId),
      move(a1, a2, kidA.memberId),
      move(null, a1, kidA.memberId),
      move(a2, null, kidA.memberId),
      move(null, aGone, kidA.memberId),
      move(b1, pool, kidB.memberId),
      move(a1, b1, kidA.memberId),
      give(family.adminMemberId, kidA.memberId),
      give(kidA.memberId, kidB.memberId),
      { ...move(otherPool, null, other.adminMemberId), family_id: other.familyId },
    ])
    expect(insertError).toBeNull()
    // Deleting a bucket nulls the move's bucket ids (the case migration 77 fixed).
    const { error: deleteError } = await svc.from('buckets').delete().eq('id', aGone)
    expect(deleteError).toBeNull()

    const { data: all, error: allError } = await svc
      .from('transactions')
      .select('id')
      .eq('family_id', family.familyId)
    expect(allError).toBeNull()
    expect(all).toHaveLength(12)

    const viewers = [
      ['admin', family.adminEmail, family.adminPassword],
      ['member', member.email, member.password],
      ['kidA', kidA.email, kidA.password],
      ['kidB', kidB.email, kidB.password],
    ] as const
    const seen: Record<string, number> = {}
    for (const [label, email, password] of viewers) {
      const client = await userClient(email, password)
      const expected: string[] = []
      for (const { id } of all ?? []) {
        const { data, error } = await client.rpc('transaction_visible_to_caller', {
          p_transaction_id: id,
        })
        expect(error).toBeNull()
        if (data) expected.push(id)
      }

      const { data: rows, error } = await client.from(TRANSACTIONS_CLIENT).select('id')
      expect(error).toBeNull()
      expect(rows?.map((r) => r.id).sort(), label).toEqual(expected.sort())

      const { data: tableRows } = await client.from('transactions').select('id')
      expect(tableRows?.map((r) => r.id).sort(), label).toEqual(expected.sort())

      const { count } = await client
        .from(TRANSACTIONS_CLIENT)
        .select('id', { count: 'exact', head: true })
      expect(count, label).toBe(expected.length)
      seen[label] = expected.length
    }
    // Sanity: the roles see different slices, so the comparison means something.
    expect(seen).toEqual({ admin: 8, member: 5, kidA: 8, kidB: 3 })
  })
})
