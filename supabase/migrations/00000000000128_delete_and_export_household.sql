-- =====================================================================
-- Delete a household, leave a household, export your data.
-- =====================================================================
--
-- Settings → Your data (docs/DATA_RIGHTS.md):
--   * delete_household(): the account owner deletes the whole household:
--     every member (kids included), their logins (auth.users, PIN-only
--     internal users too), bank credentials (simplefin_connections,
--     plaid_items, teller_enrollments cascade from families) and all data.
--     Until now a family delete cascaded but left auth.users rows behind.
--   * leave_household(): any other adult (co-admin or Shared) deletes their
--     own member row and login. The household and its history stay.
--   * export_household_data(): admins and Shared download what they can see
--     in the app as JSON. SECURITY INVOKER, so RLS scopes every row exactly
--     as the app's own reads do. Kids get neither export nor deletion.
--
-- Both deletes require a sign-in in the last 10 minutes (any method: the
-- JWT's amr timestamps are set at sign-in and survive token refresh), so a
-- phone left unlocked can't delete a household. Refusal: SQLSTATE 28000,
-- which the client turns into "Sign in again to continue".
--
-- Plain SQL like end_demo (migration 123), not an Edge Function: deleting
-- auth.users from a SECURITY DEFINER function owned by postgres is how
-- demo households already go, and it keeps every rule testable in tests/db.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. _signed_in_recently(claims): true when any amr entry is from the last
--    10 minutes. Takes the claims as an argument so tests can probe it.
-- ---------------------------------------------------------------------
create or replace function public._signed_in_recently(p_claims jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (
      select max((a ->> 'timestamp')::bigint)
        from jsonb_array_elements(
               case when jsonb_typeof(p_claims -> 'amr') = 'array'
                    then p_claims -> 'amr' else '[]'::jsonb end
             ) a
       where a ->> 'timestamp' ~ '^[0-9]{1,12}$'
    ) >= extract(epoch from now() - interval '10 minutes'),
    false
  );
$$;

revoke all on function public._signed_in_recently(jsonb) from public, anon, authenticated;
grant execute on function public._signed_in_recently(jsonb) to service_role;

-- ---------------------------------------------------------------------
-- 2. _delete_families(ids): the households and every login in them.
--    Same order as _delete_demo_families: rules reference buckets
--    ON DELETE RESTRICT and plans reference rules.
-- ---------------------------------------------------------------------
create or replace function public._delete_families(p_family_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_users uuid[] := array(
    select fm.user_id from public.family_members fm
     where fm.family_id = any (p_family_ids)
       and fm.user_id is not null
  );
begin
  delete from public.plans
   where family_id = any (p_family_ids);
  delete from public.auto_organizes
   where family_id = any (p_family_ids);
  delete from public.families
   where id = any (p_family_ids);
  -- family_members.user_id is unique, so these logins belong to no other
  -- household. Sessions, identities and passkeys cascade from auth.users.
  delete from auth.users
   where id = any (v_users);
end;
$$;

revoke all on function public._delete_families(uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. delete_household(): account owner only, real household only (a demo
--    uses end_demo), fresh sign-in.
-- ---------------------------------------------------------------------
create or replace function public.delete_household()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_family_id uuid;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select fm.family_id
    into v_family_id
    from public.family_members fm
    join public.families f on f.id = fm.family_id
   where fm.user_id = uid
     and fm.is_account_owner
     and f.demo_expires_at is null;
  if v_family_id is null then
    raise exception 'Only the account owner can delete the household'
      using errcode = '42501';
  end if;

  if not public._signed_in_recently(auth.jwt()) then
    raise exception 'Sign in again to continue' using errcode = '28000';
  end if;

  perform public._delete_families(array[v_family_id]);
end;
$$;

revoke all on function public.delete_household() from public, anon;
grant execute on function public.delete_household() to authenticated;

-- ---------------------------------------------------------------------
-- 4. leave_household(): any adult but the account owner, fresh sign-in.
--    Transactions keep their *_name snapshots; their member ids go null.
--
--    The app files adults' buckets under the shared pool (owner null), but
--    an adult can still own buckets and rules (older data, direct API).
--    member_float already counts those buckets as shared-pool money, so they
--    go to the pool instead of cascading away with the member row: no money
--    moves, nothing is lost, and a pool rule line pointing at one of them
--    (auto_organize_lines.bucket_id is ON DELETE RESTRICT) can't block the
--    leave. A bucket whose name the pool already uses gets the leaver's name
--    appended (buckets_family_owner_name_key). Their rules arrive paused.
-- ---------------------------------------------------------------------
create or replace function public._pool_bucket_name(
  p_family_id uuid,
  p_name text,
  p_member_name text
)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_suffix text;
  v_candidate text := p_name;
  n int := 1;
begin
  while exists (
    select 1 from public.buckets b
     where b.family_id = p_family_id
       and b.owner_member_id is null
       and lower(btrim(b.name)) = lower(btrim(v_candidate))
  ) loop
    v_suffix := ' (' || left(btrim(p_member_name), 20)
                || case when n > 1 then ' ' || n else '' end || ')';
    v_candidate := left(btrim(p_name), 40 - char_length(v_suffix)) || v_suffix;
    n := n + 1;
  end loop;
  return v_candidate;
end;
$$;

revoke all on function public._pool_bucket_name(uuid, text, text) from public, anon, authenticated;

create or replace function public.leave_household()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_member public.family_members%rowtype;
  v_bucket record;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select fm.*
    into v_member
    from public.family_members fm
    join public.families f on f.id = fm.family_id
   where fm.user_id = uid
     and f.demo_expires_at is null;
  if v_member.id is null
     or v_member.is_account_owner
     or v_member.role not in ('admin', 'member') then
    raise exception 'You can''t leave this household' using errcode = '42501';
  end if;

  if not public._signed_in_recently(auth.jwt()) then
    raise exception 'Sign in again to continue' using errcode = '28000';
  end if;

  for v_bucket in
    select b.id, b.name from public.buckets b
     where b.owner_member_id = v_member.id
     order by b.created_at
  loop
    update public.buckets
       set owner_member_id = null,
           name = public._pool_bucket_name(v_member.family_id, v_bucket.name, v_member.name)
     where id = v_bucket.id;
  end loop;
  -- Paused: a rule someone set up for themselves shouldn't keep moving
  -- household money on a schedule after they leave. An admin can resume it.
  update public.auto_organizes
     set owner_member_id = null,
         paused = true
   where owner_member_id = v_member.id;

  delete from public.family_members where id = v_member.id;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.leave_household() from public, anon;
grant execute on function public.leave_household() to authenticated;

-- ---------------------------------------------------------------------
-- 5. export_household_data(): one JSON document of what the caller can see.
--    SECURITY INVOKER: RLS and column grants apply to every select below.
--    Never includes PIN hashes, join codes, bank credentials or provider ids.
-- ---------------------------------------------------------------------
create or replace function public.export_household_data()
returns json
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_family_id uuid := public.auth_family_id();
begin
  if v_family_id is null
     or public.auth_role() not in ('admin', 'member') then
    raise exception 'Export is for adults in a household' using errcode = '42501';
  end if;

  return json_build_object(
    'format', 'bucket-my-money-export',
    'version', 1,
    'exported_at', now(),
    'household', (
      select json_build_object(
               'name', f.name,
               'timezone', f.timezone,
               'created_at', f.created_at)
        from public.families f
       where f.id = v_family_id
    ),
    'members', coalesce((
      select json_agg(json_build_object(
               'id', m.id,
               'name', m.name,
               'role', m.role,
               'is_account_owner', m.is_account_owner,
               'created_at', m.created_at) order by m.created_at)
        from public.family_members m
       where m.family_id = v_family_id
    ), '[]'::json),
    'money_sources', coalesce((
      select json_agg(json_build_object(
               'id', a.id,
               'owner_member_id', a.owner_member_id,
               'source', a.source,
               'institution_name', a.institution_name,
               'account_name', a.account_name,
               'account_type', a.account_type,
               'current_balance', a.current_balance,
               'pending_payment_credit', a.pending_payment_credit,
               'last_synced_at', a.last_synced_at,
               'created_at', a.created_at) order by a.created_at)
        from public.accounts a
       where a.family_id = v_family_id
    ), '[]'::json),
    'buckets', coalesce((
      select json_agg(json_build_object(
               'id', b.id,
               'owner_member_id', b.owner_member_id,
               'name', b.name,
               'allocated_amount', b.allocated_amount,
               'notes', b.notes,
               'created_at', b.created_at) order by b.display_order, b.created_at)
        from public.buckets b
       where b.family_id = v_family_id
    ), '[]'::json),
    'history', coalesce((
      select jsonb_agg(to_jsonb(t) - 'family_id' order by t.created_at)
        from public.transactions_client t
       where t.family_id = v_family_id
    ), '[]'::jsonb),
    'auto_bucket_rules', coalesce((
      select jsonb_agg(
               (to_jsonb(r) - 'family_id')
               || jsonb_build_object('lines', coalesce((
                    select jsonb_agg(to_jsonb(l) - 'auto_organize_id' order by l.sort_order)
                      from public.auto_organize_lines l
                     where l.auto_organize_id = r.id
                  ), '[]'::jsonb))
               order by r.created_at)
        from public.auto_organizes r
       where r.family_id = v_family_id
    ), '[]'::jsonb),
    'plan', (
      select (to_jsonb(p) - 'family_id')
             || jsonb_build_object('lines', coalesce((
                  select jsonb_agg(to_jsonb(l) - 'family_id' - 'plan_id' order by l.section, l.sort_order)
                    from public.plan_lines l
                   where l.plan_id = p.id
                ), '[]'::jsonb))
        from public.plans p
       where p.family_id = v_family_id
       limit 1
    ),
    'bitcoin_entries', coalesce((
      select jsonb_agg(to_jsonb(e) - 'family_id' order by e.purchased_on)
        from public.bitcoin_entries e
       where e.family_id = v_family_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.export_household_data() from public, anon;
grant execute on function public.export_household_data() to authenticated;
