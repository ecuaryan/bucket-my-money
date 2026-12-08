-- =====================================================================
-- Adults cannot touch a kid's buckets.
--
-- RLS already hides a kid's buckets from adults ("parents don't need to
-- know"), so the app never offers it, but move_money and delete_bucket are
-- SECURITY DEFINER and only checked family scope for adults. An admin or
-- Shared member who knew a kid's bucket id could move money in or out of it,
-- changing the kid's Unbucketed without a Give, and an admin could delete it,
-- reclaiming its money into the household.
--
-- * move_money: an adult caller is refused (42501) when either bucket belongs
--   to a kid. Kids' own moves and household moves are unchanged.
-- * delete_bucket: an admin may no longer delete a kid's bucket; the kid
--   still can. Removing a member still deletes their buckets by cascade.
-- * buckets.owner_member_id: no longer updatable by signed-in clients. The
--   app never changes a bucket's owner, and handing a funded household
--   bucket to a kid would raise the kid's Unbucketed without a Give. Today
--   that is stopped only incidentally (RLS refuses a new row the admin can't
--   see, and PostgREST's safeupdate refuses an UPDATE with no filter); the
--   revoke makes it explicit. Adults reach a kid's money only through
--   give_money and return_from_child.
--
-- Auto-bucket needs no change: a rule's lines must target buckets owned by
-- the rule's owner, adults can only write household rules (RLS), and a kid's
-- rule runs only for that kid.
--
-- Bodies are otherwise copied from 122 (the latest definitions);
-- CREATE OR REPLACE keeps existing grants.
-- =====================================================================

create or replace function public.move_money(p_from_bucket_id uuid, p_to_bucket_id uuid, p_amount numeric, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_caller_member_id uuid := public.auth_member_id();
  v_caller_role      text := public.auth_role();
  v_caller_family    uuid := public.auth_family_id();
  v_from_family      uuid;
  v_to_family        uuid;
  v_from_owner       uuid;
  v_to_owner         uuid;
  v_from_kid         boolean := false;
  v_to_kid           boolean := false;
  v_from_balance     numeric;
  v_from_balance_after numeric;
  v_to_balance_before numeric;
  v_to_balance_after numeric;
  v_from_name        text;
  v_to_name          text;
  v_float_before numeric;
  v_float_after numeric;
  v_transaction_id   uuid;
begin
  if v_caller_member_id is null or v_caller_family is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive' using errcode = '22023';
  end if;
  perform public.assert_whole_cents(p_amount);
  if p_from_bucket_id is null and p_to_bucket_id is null then
    raise exception 'at least one bucket must be specified' using errcode = '22023';
  end if;
  if p_from_bucket_id is not distinct from p_to_bucket_id then
    raise exception 'source and destination must differ' using errcode = '22023';
  end if;
  if p_note is not null and length(p_note) > 280 then
    raise exception 'note too long' using errcode = '22001';
  end if;

  if p_from_bucket_id is null or p_to_bucket_id is null then
    v_float_before := public.member_float(v_caller_member_id);
  end if;

  if p_from_bucket_id is not null then
    select family_id, owner_member_id, allocated_amount, name
      into v_from_family, v_from_owner, v_from_balance, v_from_name
      from public.buckets
     where id = p_from_bucket_id
       for update;
    if not found then
      raise exception 'source bucket not found' using errcode = 'P0002';
    end if;
    if v_from_family <> v_caller_family then
      raise exception 'source bucket not in your family' using errcode = '42501';
    end if;
    if v_caller_role = 'child' and v_from_owner is distinct from v_caller_member_id then
      raise exception 'children can only move from their own buckets'
        using errcode = '42501';
    end if;
    v_from_kid := exists (
      select 1
        from public.family_members fm
       where fm.id = v_from_owner
         and fm.role = 'child'
    );
    -- A kid's buckets are theirs alone: adults reach a kid's money only
    -- through give_money and return_from_child, never their buckets.
    if v_caller_role <> 'child' and v_from_kid then
      raise exception 'adults cannot move money out of a kid''s bucket'
        using errcode = '42501';
    end if;
    -- A household bucket may go below zero (overspent until it is refilled).
    -- A kid's bucket may not: a kid's Unbucketed is what they can Give, so an
    -- overdrawn kid bucket would let them give away money that isn't there.
    if v_from_balance < p_amount and v_from_kid then
      raise exception 'insufficient funds in source bucket' using errcode = '23514';
    end if;
    v_from_balance_after := v_from_balance - p_amount;
  end if;

  if p_to_bucket_id is not null then
    select family_id, owner_member_id, allocated_amount, name
      into v_to_family, v_to_owner, v_to_balance_before, v_to_name
      from public.buckets
     where id = p_to_bucket_id
       for update;
    if not found then
      raise exception 'destination bucket not found' using errcode = 'P0002';
    end if;
    if v_to_family <> v_caller_family then
      raise exception 'destination bucket not in your family' using errcode = '42501';
    end if;
    if v_caller_role = 'child' and v_to_owner is distinct from v_caller_member_id then
      raise exception 'children can only move to their own buckets'
        using errcode = '42501';
    end if;
    v_to_kid := exists (
      select 1
        from public.family_members fm
       where fm.id = v_to_owner
         and fm.role = 'child'
    );
    if v_caller_role <> 'child' and v_to_kid then
      raise exception 'adults cannot move money into a kid''s bucket'
        using errcode = '42501';
    end if;
    v_to_balance_after := v_to_balance_before + p_amount;
  end if;

  if p_from_bucket_id is not null then
    update public.buckets
       set allocated_amount = allocated_amount - p_amount
     where id = p_from_bucket_id;
  end if;
  if p_to_bucket_id is not null then
    update public.buckets
       set allocated_amount = allocated_amount + p_amount
     where id = p_to_bucket_id;
  end if;

  if p_from_bucket_id is null or p_to_bucket_id is null then
    v_float_after := public.member_float(v_caller_member_id);
  end if;

  insert into public.transactions (
    family_id,
    type,
    amount,
    from_bucket_id,
    to_bucket_id,
    from_bucket_name,
    to_bucket_name,
    from_bucket_balance_before,
    from_bucket_balance_after,
    to_bucket_balance_before,
    to_bucket_balance_after,
    float_balance_before,
    float_balance_after,
    from_member_id,
    note
  ) values (
    v_caller_family,
    'bucket_move',
    p_amount,
    p_from_bucket_id,
    p_to_bucket_id,
    v_from_name,
    v_to_name,
    v_from_balance,
    v_from_balance_after,
    v_to_balance_before,
    v_to_balance_after,
    v_float_before,
    v_float_after,
    v_caller_member_id,
    p_note
  )
  returning id into v_transaction_id;

  return v_transaction_id;
end;
$function$;

create or replace function public.delete_bucket(p_bucket_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_caller_family uuid := public.auth_family_id();
  v_caller_role   text := public.auth_role();
  v_member        uuid := public.auth_member_id();
  v_bucket        public.buckets%rowtype;
  v_affected      uuid[];
begin
  if v_caller_family is null or v_member is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select *
    into v_bucket
    from public.buckets
   where id = p_bucket_id
     and family_id = v_caller_family
   for update;

  if not found then
    raise exception 'bucket not found' using errcode = 'P0002';
  end if;

  if v_caller_role = 'admin' then
    -- Only the kid deletes a kid's bucket (and its money stays theirs).
    if exists (
      select 1
        from public.family_members fm
       where fm.id = v_bucket.owner_member_id
         and fm.role = 'child'
    ) then
      raise exception 'not authorized' using errcode = '42501';
    end if;
  elsif v_caller_role = 'child' then
    if v_bucket.owner_member_id is distinct from v_member then
      raise exception 'not authorized' using errcode = '42501';
    end if;
  else
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct l.auto_organize_id), '{}'::uuid[])
    into v_affected
    from public.auto_organize_lines l
    join public.auto_organizes ao on ao.id = l.auto_organize_id
   where l.bucket_id = p_bucket_id
     and ao.family_id = v_caller_family;

  -- (lock order) Take the plan, then its linked rule, before any rule line, the
  -- same order as the plan sync, so a concurrent plan edit can't deadlock with
  -- this delete's cascade into plan_lines.
  perform 1 from public.plans where family_id = v_caller_family for update;
  perform 1
     from public.auto_organizes ao
    where ao.family_id = v_caller_family
      and exists (select 1 from public.plans p where p.auto_organize_id = ao.id)
      for update;

  -- This bucket's line may belong to a rule linked to the Plan, whose lines
  -- only the plan sync may write; removing a deleted bucket is that sync's job
  -- too, so allow it here (transaction-local).
  perform set_config('app.plan_sync', 'on', true);
  delete from public.auto_organize_lines
   where bucket_id = p_bucket_id
     and auto_organize_id = any(v_affected);
  perform set_config('app.plan_sync', 'off', true);

  -- A rule left with no lines is removed, unless the Plan links it: the plan
  -- keeps its rule even when no bucket line currently sends money.
  delete from public.auto_organizes ao
   where ao.id = any(v_affected)
     and ao.family_id = v_caller_family
     and not exists (
       select 1
         from public.auto_organize_lines l
        where l.auto_organize_id = ao.id
     )
     and not exists (
       select 1 from public.plans p where p.auto_organize_id = ao.id
     );

  delete from public.auto_organizes
   where destination_bucket_id = p_bucket_id
     and family_id = v_caller_family;

  if v_bucket.allocated_amount > 0 then
    perform public.move_money(
      p_bucket_id,
      null,
      v_bucket.allocated_amount,
      'Bucket deleted'
    );
  elsif v_bucket.allocated_amount < 0 then
    -- An overspent bucket is settled from Unbucketed first, so the shortfall
    -- shows in History instead of silently lowering Unbucketed.
    perform public.move_money(
      null,
      p_bucket_id,
      -v_bucket.allocated_amount,
      'Bucket deleted'
    );
  end if;

  delete from public.buckets
   where id = p_bucket_id
     and family_id = v_caller_family;
end;
$function$;

-- The client grant was update (name, owner_member_id) (migration 5) plus
-- notes (96); keep name and notes.
revoke update (owner_member_id) on public.buckets from authenticated;
