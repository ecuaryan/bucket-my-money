-- =====================================================================
-- Household buckets may go below zero.
--
-- Spending more than a bucket holds is real: the bank balance already fell.
-- Moving that spend out of the bucket used to stop at $0, leaving the rest as
-- red Unbucketed. Now the bucket itself goes negative (shown red in the app),
-- so the overspend sits where it happened until the next Auto-bucket run or a
-- move refills it. Top-up rules fill to target from below zero; save-off rules
-- never sweep a bucket at or below its keep amount (unchanged).
--
-- * move_money: a bucket source may go below zero, unless the bucket belongs
--   to a kid. A kid's Unbucketed (member_float) counts their buckets, and
--   give_money spends that Unbucketed, so an overdrawn kid bucket would mint
--   money a kid could give away. Kid buckets keep the $0 floor for every
--   caller.
-- * give_money: the ledger is unchanged (an overspent bucket's shortfall sits
--   in Unbucketed as its counterweight), but that shortfall is not real cash.
--   Give now checks Unbucketed minus the giver's overspent buckets
--   (member_overspent), so an adult cannot overdraw a bucket and give the
--   result to a kid. Both are read in one statement (one snapshot), and adult
--   gives in a household are serialized (advisory lock), since adults share
--   one Unbucketed and two could otherwise spend it at once.
-- * delete_bucket: a negative bucket is settled from Unbucketed (a History
--   row, note 'Bucket deleted') before it is deleted, mirroring the reclaim of
--   a funded bucket. Without it the shortfall would vanish from History.
-- * buckets trigger: a bucket below zero cannot be handed to a kid by
--   changing owner_member_id (the column is client-updatable).
--
-- Bodies are otherwise copied from their current definitions (move_money,
-- give_money: 114, delete_bucket: 116); CREATE OR REPLACE keeps existing
-- grants.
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
    -- A household bucket may go below zero (overspent until it is refilled).
    -- A kid's bucket may not: a kid's Unbucketed is what they can Give, so an
    -- overdrawn kid bucket would let them give away money that isn't there.
    if v_from_balance < p_amount
       and v_from_owner is not null
       and exists (
         select 1
           from public.family_members fm
          where fm.id = v_from_owner
            and fm.role = 'child'
       ) then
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
    null;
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

-- ---------------------------------------------------------------------
-- member_overspent: how far below zero the buckets counted in
-- member_float(p_member_id) are, in total (same bucket scope: household and
-- adult-owned buckets for an adult, their own buckets for a kid). Internal
-- helper for give_money; not callable by clients.
-- ---------------------------------------------------------------------
create or replace function public.member_overspent(p_member_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(-b.allocated_amount), 0)
    from public.family_members m
    join public.buckets b on b.family_id = m.family_id
   where m.id = p_member_id
     and b.allocated_amount < 0
     and case
           when m.role = 'child' then b.owner_member_id = m.id
           else b.owner_member_id is null
                or exists (
                  select 1
                    from public.family_members fm
                   where fm.id = b.owner_member_id
                     and fm.role in ('admin', 'member')
                )
         end;
$$;

revoke all on function public.member_overspent(uuid) from public, anon, authenticated;
grant execute on function public.member_overspent(uuid) to service_role;

create or replace function public.give_money(p_to_member_id uuid, p_amount numeric, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_caller_member_id uuid := public.auth_member_id();
  v_caller_role      text := public.auth_role();
  v_caller_family    uuid := public.auth_family_id();
  v_caller_name      text;
  v_to_role          text;
  v_to_family        uuid;
  v_to_name          text;
  v_available        numeric;
  v_float_member_id uuid;
  v_from_member_balance_before numeric;
  v_from_member_balance_after numeric;
  v_to_member_balance_before numeric;
  v_to_member_balance_after numeric;
  v_float_balance_before numeric;
  v_float_balance_after numeric;
  v_transaction_id   uuid;
begin
  if v_caller_member_id is null or v_caller_family is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive' using errcode = '22023';
  end if;
  perform public.assert_whole_cents(p_amount);

  if p_to_member_id is null then
    raise exception 'recipient is required' using errcode = '22023';
  end if;

  if p_to_member_id = v_caller_member_id then
    raise exception 'cannot give to yourself' using errcode = '22023';
  end if;

  if p_note is not null and length(p_note) > 280 then
    raise exception 'note too long' using errcode = '22001';
  end if;

  select name
    into v_caller_name
    from public.family_members
   where id = v_caller_member_id;

  -- Lock sender AND recipient together, in id order (no deadlock when two
  -- children give to each other). Serializes concurrent gives from one sender
  -- and against return_from_child, so the balance check below cannot race.
  perform 1
    from public.family_members
   where id in (v_caller_member_id, p_to_member_id)
     and family_id = v_caller_family
   order by id
   for update;

  select family_id, role, name
    into v_to_family, v_to_role, v_to_name
    from public.family_members
   where id = p_to_member_id;

  if not found then
    raise exception 'recipient not found' using errcode = 'P0002';
  end if;

  if v_to_family <> v_caller_family then
    raise exception 'recipient not in your family' using errcode = '42501';
  end if;

  if public.member_has_linked_account(v_caller_member_id) then
    raise exception 'your linked account settles at the bank, not by giving'
      using errcode = '22023';
  end if;

  if public.member_has_linked_account(p_to_member_id) then
    raise exception 'that member has a linked bank account — settle through the bank'
      using errcode = '22023';
  end if;

  if v_caller_role in ('admin', 'member') and v_to_role in ('admin', 'member') then
    raise exception 'adults share one pool — give to a child instead' using errcode = '22023';
  end if;

  if v_caller_role in ('admin', 'member') and v_to_role = 'child' then
    -- Adults share one Unbucketed: serialize every adult give in the household
    -- (taken after the member-row locks above, so no lock cycle), then read
    -- Unbucketed and the overspend in one statement so both see one snapshot.
    perform pg_advisory_xact_lock(hashtext('give_money:' || v_caller_family::text)::bigint);
    select public.member_float(v_caller_member_id),
           public.member_overspent(v_caller_member_id)
      into v_float_balance_before, v_available;
    v_available := v_float_balance_before - v_available;
    if coalesce(v_available, 0) < p_amount then
      raise exception 'insufficient float balance' using errcode = '23514';
    end if;
    v_float_member_id := v_caller_member_id;
    v_to_member_balance_before := public.member_child_virtual_balance(p_to_member_id);
    v_to_member_balance_after := v_to_member_balance_before + p_amount;
  elsif v_caller_role = 'child' then
    select public.member_float(v_caller_member_id)
           - public.member_overspent(v_caller_member_id)
      into v_available;
    if coalesce(v_available, 0) < p_amount then
      raise exception 'insufficient float balance' using errcode = '23514';
    end if;
    v_from_member_balance_before := public.member_child_virtual_balance(v_caller_member_id);
    v_from_member_balance_after := v_from_member_balance_before - p_amount;
    if v_to_role = 'child' then
      v_to_member_balance_before := public.member_child_virtual_balance(p_to_member_id);
      v_to_member_balance_after := v_to_member_balance_before + p_amount;
    elsif v_to_role in ('admin', 'member') then
      v_float_member_id := p_to_member_id;
      v_float_balance_before := public.member_float(p_to_member_id);
    end if;
  end if;

  insert into public.transactions (
    family_id,
    type,
    amount,
    from_member_id,
    to_member_id,
    from_member_name,
    to_member_name,
    from_member_balance_before,
    from_member_balance_after,
    to_member_balance_before,
    to_member_balance_after,
    float_balance_before,
    float_balance_after,
    note
  ) values (
    v_caller_family,
    'give',
    p_amount,
    v_caller_member_id,
    p_to_member_id,
    v_caller_name,
    v_to_name,
    v_from_member_balance_before,
    v_from_member_balance_after,
    v_to_member_balance_before,
    v_to_member_balance_after,
    v_float_balance_before,
    null,
    p_note
  )
  returning id into v_transaction_id;

  if v_float_member_id is not null then
    v_float_balance_after :=
      public.member_float(v_float_member_id);
    update public.transactions
       set float_balance_after = v_float_balance_after
     where id = v_transaction_id;
  end if;

  return v_transaction_id;
end;
$function$;


-- ---------------------------------------------------------------------
-- A bucket below zero cannot change hands to a kid: the kid's Unbucketed
-- would rise by the shortfall. Kid buckets never go below zero otherwise.
-- ---------------------------------------------------------------------
create or replace function public._buckets_no_negative_kid_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.allocated_amount < 0
     and new.owner_member_id is not null
     and exists (
       select 1 from public.family_members fm
        where fm.id = new.owner_member_id and fm.role = 'child'
     ) then
    raise exception 'a bucket below zero cannot belong to a kid' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public._buckets_no_negative_kid_owner() from public, anon, authenticated;

create trigger buckets_no_negative_kid_owner
  before update of owner_member_id on public.buckets
  for each row
  when (new.owner_member_id is distinct from old.owner_member_id)
  execute function public._buckets_no_negative_kid_owner();
