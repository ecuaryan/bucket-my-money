import { describe, expect, it } from 'vitest'
import {
  addMember,
  createAdminFamily,
  getFloatBalance,
  getBucketAllocation,
  insertBucket,
  moveMoney,
  giveMoney,
  serviceClient,
  setBucketAllocation,
  userClient,
} from './fixtures'


describe('move_money RPC', () => {
  it('moves allocated amount between buckets and logs a transaction', async () => {
    const family = await createAdminFamily('move-happy')
    const svc = serviceClient()
    const fromId = await insertBucket(svc, family.familyId, 'Groceries', null)
    const toId = await insertBucket(svc, family.familyId, 'Gas', null)
    await setBucketAllocation(svc, fromId, 100)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const txId = await moveMoney(admin, {
      fromBucketId: fromId,
      toBucketId: toId,
      amount: 40,
      note: 'test move',
    })

    expect(txId).toBeTruthy()
    expect(await getBucketAllocation(svc, fromId)).toBe(60)
    expect(await getBucketAllocation(svc, toId)).toBe(40)

    const { data: tx, error } = await svc
      .from('transactions')
      .select(
        'type, amount, from_bucket_id, to_bucket_id, from_bucket_name, to_bucket_name, from_bucket_balance_before, from_bucket_balance_after, to_bucket_balance_before, to_bucket_balance_after, float_balance_before, float_balance_after, from_member_id, note',
      )
      .eq('id', txId)
      .single()
    expect(error).toBeNull()
    expect(tx).toMatchObject({
      type: 'bucket_move',
      amount: 40,
      from_bucket_id: fromId,
      to_bucket_id: toId,
      from_bucket_name: 'Groceries',
      to_bucket_name: 'Gas',
      from_member_id: family.adminMemberId,
      note: 'test move',
    })
    expect(Number(tx?.from_bucket_balance_before)).toBe(100)
    expect(Number(tx?.from_bucket_balance_after)).toBe(60)
    expect(Number(tx?.to_bucket_balance_before)).toBe(0)
    expect(Number(tx?.to_bucket_balance_after)).toBe(40)
    expect(tx?.float_balance_before).toBeNull()
    expect(tx?.float_balance_after).toBeNull()
  })

  it('records the member who performed the move', async () => {
    const family = await createAdminFamily('move-actor-member')
    const member = await addMember(family.familyId, 'member', 'Jamie')
    const svc = serviceClient()
    const fromId = await insertBucket(svc, family.familyId, 'Pool A', null)
    const toId = await insertBucket(svc, family.familyId, 'Pool B', null)
    await setBucketAllocation(svc, fromId, 30)

    const memberClient = await userClient(member.email, member.password)
    const txId = await moveMoney(memberClient, {
      fromBucketId: fromId,
      toBucketId: toId,
      amount: 10,
    })

    const { data: tx, error } = await svc
      .from('transactions')
      .select('from_member_id')
      .eq('id', txId)
      .single()
    expect(error).toBeNull()
    expect(tx?.from_member_id).toBe(member.memberId)
  })

  it('preserves history labels after the source bucket is deleted', async () => {
    const family = await createAdminFamily('move-delete-label')
    const svc = serviceClient()
    const bucketId = await insertBucket(svc, family.familyId, 'Snacks', null)
    await setBucketAllocation(svc, bucketId, 20)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const txId = await moveMoney(admin, {
      fromBucketId: bucketId,
      toBucketId: null,
      amount: 15,
    })

    const { error: deleteError } = await svc
      .from('buckets')
      .delete()
      .eq('id', bucketId)
    expect(deleteError).toBeNull()

    const { data: tx, error } = await svc
      .from('transactions')
      .select(
        'from_bucket_id, to_bucket_id, from_bucket_name, to_bucket_name, float_balance_before, float_balance_after',
      )
      .eq('id', txId)
      .single()
    expect(error).toBeNull()
    expect(tx).toMatchObject({
      from_bucket_id: null,
      to_bucket_id: null,
      from_bucket_name: 'Snacks',
      to_bucket_name: null,
    })
    expect(Number(tx?.float_balance_after) - Number(tx?.float_balance_before)).toBe(
      15,
    )
  })

  it('does not rewrite snapshot names when a bucket is renamed', async () => {
    const family = await createAdminFamily('move-rename-label')
    const svc = serviceClient()
    const bucketId = await insertBucket(svc, family.familyId, 'Fun', null)
    await setBucketAllocation(svc, bucketId, 10)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const txId = await moveMoney(admin, {
      fromBucketId: null,
      toBucketId: bucketId,
      amount: 5,
    })

    const { error: renameError } = await svc
      .from('buckets')
      .update({ name: 'Entertainment' })
      .eq('id', bucketId)
    expect(renameError).toBeNull()

    const { data: tx, error } = await svc
      .from('transactions')
      .select(
        'to_bucket_name, float_balance_before, float_balance_after',
      )
      .eq('id', txId)
      .single()
    expect(error).toBeNull()
    expect(tx?.to_bucket_name).toBe('Fun')
    expect(Number(tx?.float_balance_before) - Number(tx?.float_balance_after)).toBe(5)
  })

  it('member can move money between adult-visible buckets', async () => {
    const family = await createAdminFamily('move-member')
    const member = await addMember(family.familyId, 'member', 'Jamie')
    const svc = serviceClient()
    const fromId = await insertBucket(svc, family.familyId, 'Pool A', null)
    const toId = await insertBucket(svc, family.familyId, 'Pool B', null)
    await setBucketAllocation(svc, fromId, 50)

    const memberClient = await userClient(member.email, member.password)
    await moveMoney(memberClient, {
      fromBucketId: fromId,
      toBucketId: toId,
      amount: 20,
    })

    expect(await getBucketAllocation(svc, fromId)).toBe(30)
    expect(await getBucketAllocation(svc, toId)).toBe(20)
  })

  it('lets a household bucket go below zero into another bucket', async () => {
    const family = await createAdminFamily('move-negative-bucket')
    const svc = serviceClient()
    const fromId = await insertBucket(svc, family.familyId, 'Small', null)
    const toId = await insertBucket(svc, family.familyId, 'Other', null)
    await setBucketAllocation(svc, fromId, 10)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    await moveMoney(admin, { fromBucketId: fromId, toBucketId: toId, amount: 25 })

    expect(await getBucketAllocation(svc, fromId)).toBe(-15)
    expect(await getBucketAllocation(svc, toId)).toBe(25)
  })

  it('covers an overspend: bucket → Unbucketed below zero, snapshots signed', async () => {
    const family = await createAdminFamily('move-negative-cover')
    const member = await addMember(family.familyId, 'member', 'Partner')
    const svc = serviceClient()
    await svc.from('accounts').insert({
      family_id: family.familyId,
      owner_member_id: null,
      teller_account_id: `test-${crypto.randomUUID()}`,
      account_type: 'checking',
      // Cash was 100 with 50 in Groceries; a 70 grocery run posted: Unbucketed -20.
      current_balance: 30,
    })
    const groceries = await insertBucket(svc, family.familyId, 'Groceries', null, 50)
    const memberClient = await userClient(member.email, member.password)
    expect(await getFloatBalance(memberClient)).toBe(-20)

    const txId = await moveMoney(memberClient, {
      fromBucketId: groceries,
      toBucketId: null,
      amount: 70,
    })

    expect(await getBucketAllocation(svc, groceries)).toBe(-20)
    expect(await getFloatBalance(memberClient)).toBe(50)
    const { data: tx } = await svc
      .from('transactions')
      .select(
        'from_bucket_balance_before, from_bucket_balance_after, float_balance_before, float_balance_after',
      )
      .eq('id', txId)
      .single()
    expect(Number(tx?.from_bucket_balance_before)).toBe(50)
    expect(Number(tx?.from_bucket_balance_after)).toBe(-20)
    expect(Number(tx?.float_balance_before)).toBe(-20)
    expect(Number(tx?.float_balance_after)).toBe(50)

    // Already below zero: a further move still works and stays exact.
    await moveMoney(memberClient, { fromBucketId: groceries, toBucketId: null, amount: 5 })
    expect(await getBucketAllocation(svc, groceries)).toBe(-25)
  })

  it('child cannot take their own bucket below zero', async () => {
    const family = await createAdminFamily('move-child-floor')
    const child = await addMember(family.familyId, 'child', 'Casey')
    const svc = serviceClient()
    const kidBucket = await insertBucket(svc, family.familyId, 'Toys', child.memberId, 10)
    const kidOther = await insertBucket(svc, family.familyId, 'Books', child.memberId)

    const childClient = await userClient(child.email, child.password)
    for (const toBucketId of [null, kidOther]) {
      const { error } = await childClient.rpc('move_money', {
        p_from_bucket_id: kidBucket,
        p_to_bucket_id: toBucketId,
        p_amount: 25,
      })
      expect(error?.message).toMatch(/insufficient funds/i)
    }
    expect(await getBucketAllocation(svc, kidBucket)).toBe(10)
    expect(await getBucketAllocation(svc, kidOther)).toBe(0)
  })

  it('a bucket below zero cannot be handed to a kid', async () => {
    const family = await createAdminFamily('move-negative-to-kid')
    const child = await addMember(family.familyId, 'child', 'Jo')
    const svc = serviceClient()
    const fun = await insertBucket(svc, family.familyId, 'Fun', null)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    await moveMoney(admin, { fromBucketId: fun, toBucketId: null, amount: 50 })
    expect(await getBucketAllocation(svc, fun)).toBe(-50)

    // Clients can't change a bucket's owner at all (migration 129); the
    // trigger also holds for the service role (no RLS, full grants).
    const { error: adminError } = await admin
      .from('buckets')
      .update({ owner_member_id: child.memberId })
      .eq('id', fun)
    expect(adminError?.code).toBe('42501')
    const { error } = await svc
      .from('buckets')
      .update({ owner_member_id: child.memberId })
      .eq('id', fun)
    expect(error?.message).toMatch(/below zero cannot belong to a kid/i)
    const { data } = await svc.from('buckets').select('owner_member_id').eq('id', fun).single()
    expect(data?.owner_member_id).toBeNull()
  })

  it('child can move from unallocated to their own bucket', async () => {
    const family = await createAdminFamily('move-child-unalloc')
    const child = await addMember(family.familyId, 'child', 'Alex')
    const svc = serviceClient()
    await svc.from('accounts').insert({
      family_id: family.familyId,
      owner_member_id: null,
      teller_account_id: `test-${crypto.randomUUID()}`,
      account_type: 'checking',
      current_balance: 500,
    })
    const admin = await userClient(family.adminEmail, family.adminPassword)
    await giveMoney(admin, { toMemberId: child.memberId, amount: 25 })
    const kidBucket = await insertBucket(
      svc,
      family.familyId,
      'Allowance jar',
      child.memberId,
    )

    const childClient = await userClient(child.email, child.password)
    expect(await getFloatBalance(childClient)).toBe(25)

    await moveMoney(childClient, {
      fromBucketId: null,
      toBucketId: kidBucket,
      amount: 12,
    })

    expect(await getBucketAllocation(svc, kidBucket)).toBe(12)
    expect(await getFloatBalance(childClient)).toBe(13)
  })

  it('child can move between their own buckets', async () => {
    const family = await createAdminFamily('move-child-buckets')
    const child = await addMember(family.familyId, 'child', 'Sam')
    const svc = serviceClient()
    const fromId = await insertBucket(
      svc,
      family.familyId,
      'Spending',
      child.memberId,
      30,
    )
    const toId = await insertBucket(svc, family.familyId, 'Savings', child.memberId)

    const childClient = await userClient(child.email, child.password)
    await moveMoney(childClient, {
      fromBucketId: fromId,
      toBucketId: toId,
      amount: 8,
    })

    expect(await getBucketAllocation(svc, fromId)).toBe(22)
    expect(await getBucketAllocation(svc, toId)).toBe(8)
  })

  it('child cannot move to a family-pool bucket', async () => {
    const family = await createAdminFamily('move-child-pool-deny')
    const child = await addMember(family.familyId, 'child', 'Riley')
    const svc = serviceClient()
    const poolId = await insertBucket(svc, family.familyId, 'Groceries', null)
    const kidId = await insertBucket(svc, family.familyId, 'Kid stash', child.memberId)
    await setBucketAllocation(svc, kidId, 5)

    const childClient = await userClient(child.email, child.password)
    const { error } = await childClient.rpc('move_money', {
      p_from_bucket_id: kidId,
      p_to_bucket_id: poolId,
      p_amount: 1,
    })

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/children can only move to their own buckets/i)
  })

  it('authenticated clients cannot update allocated_amount directly', async () => {
    const family = await createAdminFamily('move-no-direct')
    const svc = serviceClient()
    const bucketId = await insertBucket(svc, family.familyId, 'Locked', null, 5)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    const { error } = await admin
      .from('buckets')
      .update({ allocated_amount: 999 })
      .eq('id', bucketId)

    expect(error).not.toBeNull()
    expect(await getBucketAllocation(svc, bucketId)).toBe(5)
  })
})

describe('move_money: adults and kid buckets', () => {
  async function familyWithKidBucket(slug: string) {
    const family = await createAdminFamily(slug)
    const member = await addMember(family.familyId, 'member', 'Jamie')
    const child = await addMember(family.familyId, 'child', 'Kid')
    const svc = serviceClient()
    const poolId = await insertBucket(svc, family.familyId, 'Groceries', null, 50)
    const kidId = await insertBucket(svc, family.familyId, 'Kid stash', child.memberId, 20)
    return { family, member, child, svc, poolId, kidId }
  }

  for (const role of ['admin', 'member'] as const) {
    it(`${role} cannot move out of a kid's bucket`, async () => {
      const { family, member, svc, poolId, kidId } = await familyWithKidBucket(
        `move-${role}-from-kid`,
      )
      const client =
        role === 'admin'
          ? await userClient(family.adminEmail, family.adminPassword)
          : await userClient(member.email, member.password)

      for (const to of [poolId, null]) {
        const { error } = await client.rpc('move_money', {
          p_from_bucket_id: kidId,
          p_to_bucket_id: to,
          p_amount: 5,
        })
        expect(error?.code).toBe('42501')
        expect(error?.message).toMatch(/adults cannot move money out of a kid's bucket/i)
      }
      expect(await getBucketAllocation(svc, kidId)).toBe(20)
      expect(await getBucketAllocation(svc, poolId)).toBe(50)
    })

    it(`${role} cannot move into a kid's bucket`, async () => {
      const { family, member, svc, poolId, kidId } = await familyWithKidBucket(
        `move-${role}-to-kid`,
      )
      const client =
        role === 'admin'
          ? await userClient(family.adminEmail, family.adminPassword)
          : await userClient(member.email, member.password)

      for (const from of [poolId, null]) {
        const { error } = await client.rpc('move_money', {
          p_from_bucket_id: from,
          p_to_bucket_id: kidId,
          p_amount: 5,
        })
        expect(error?.code).toBe('42501')
        expect(error?.message).toMatch(/adults cannot move money into a kid's bucket/i)
      }
      expect(await getBucketAllocation(svc, kidId)).toBe(20)
      expect(await getBucketAllocation(svc, poolId)).toBe(50)
    })
  }

  it('kid still moves their own buckets and household moves still work', async () => {
    const { family, child, svc, poolId, kidId } = await familyWithKidBucket(
      'move-kid-and-household-ok',
    )
    const kidSavings = await insertBucket(svc, family.familyId, 'Savings', child.memberId)
    const gas = await insertBucket(svc, family.familyId, 'Gas', null)

    const childClient = await userClient(child.email, child.password)
    await moveMoney(childClient, { fromBucketId: kidId, toBucketId: kidSavings, amount: 7 })
    await moveMoney(childClient, { fromBucketId: kidSavings, toBucketId: null, amount: 2 })
    expect(await getBucketAllocation(svc, kidId)).toBe(13)
    expect(await getBucketAllocation(svc, kidSavings)).toBe(5)

    const admin = await userClient(family.adminEmail, family.adminPassword)
    await moveMoney(admin, { fromBucketId: poolId, toBucketId: gas, amount: 10 })
    expect(await getBucketAllocation(svc, poolId)).toBe(40)
    expect(await getBucketAllocation(svc, gas)).toBe(10)
  })

  it("no one can hand a funded bucket to a kid or take a kid's away by owner", async () => {
    const { family, child, svc, poolId, kidId } = await familyWithKidBucket(
      'move-owner-change-deny',
    )
    const admin = await userClient(family.adminEmail, family.adminPassword)
    const childClient = await userClient(child.email, child.password)

    const attempts = [
      { client: admin, bucketId: poolId, owner: child.memberId },
      { client: childClient, bucketId: kidId, owner: null },
    ]
    for (const { client, bucketId, owner } of attempts) {
      const { error } = await client
        .from('buckets')
        .update({ owner_member_id: owner })
        .eq('id', bucketId)
      expect(error?.code).toBe('42501')
    }

    const { data } = await svc
      .from('buckets')
      .select('id, owner_member_id')
      .in('id', [poolId, kidId])
    expect(new Map(data?.map((b) => [b.id, b.owner_member_id]))).toEqual(
      new Map([
        [poolId, null],
        [kidId, child.memberId],
      ]),
    )

    // Renaming (a separate column grant) still works for both.
    expect((await admin.from('buckets').update({ name: 'Food' }).eq('id', poolId)).error).toBeNull()
    expect(
      (await childClient.from('buckets').update({ name: 'Stash' }).eq('id', kidId)).error,
    ).toBeNull()
    const { data: renamed } = await svc
      .from('buckets')
      .select('name')
      .in('id', [poolId, kidId])
      .order('name')
    expect(renamed?.map((b) => b.name)).toEqual(['Food', 'Stash'])
  })
})
