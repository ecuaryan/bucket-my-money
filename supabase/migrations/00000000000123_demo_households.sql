-- =====================================================================
-- Demo households (docs/DEMO.md).
--
-- "Try the demo" signs a visitor in anonymously (Supabase anonymous sign-in)
-- and calls start_demo(), which builds them a private, pre-filled household
-- through the same RPCs the app uses. Each visitor gets their own household,
-- isolated by family_id and RLS like any real one, and it is deleted when it
-- expires.
--
-- Anonymous sign-in hands anyone a signed-in session, so this migration also
-- bounds what that can cost:
--   * handle_new_user() never creates a household for an anonymous user, and
--     an anonymous user can only ever get a demo household (start_demo).
--   * start_demo() is throttled per IP and refuses when too many demos are
--     live, so storage stays bounded.
--   * Demo households get much lower row caps than real ones.
--   * An hourly job deletes expired demos, and anonymous users who never
--     started one or whose demo is gone.
--   * Edge Functions refuse anonymous callers (_shared/supabase.ts,
--     _shared/callerMember.ts), so a demo never reaches a bank provider, PINs
--     or passkeys.
--
-- Worst case: 100 live demos x the caps below is a few hundred thousand small
-- rows (tens of MB); a typical demo is about 60 rows.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. The demo marker. Null for every real household. Clients may read it
--    (the app shows a demo bar) but never write it: families has no UPDATE
--    grant beyond timezone.
-- ---------------------------------------------------------------------
alter table public.families add column demo_expires_at timestamptz;

create index families_demo_expires_at_idx
  on public.families (demo_expires_at)
  where demo_expires_at is not null;

grant select (demo_expires_at) on public.families to authenticated;

-- ---------------------------------------------------------------------
-- 2. Anonymous users never bootstrap a household on sign-up. Without this,
--    signInAnonymously({ options: { data: { bootstrap_family: true } } })
--    would create a real (never-expiring) household.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_family_id uuid;
  resolved_family_name text;
  resolved_display_name text;
  email_local_part text;
begin
  if coalesce(new.is_anonymous, false) then
    return new;
  end if;

  if coalesce(new.raw_user_meta_data ->> 'bootstrap_family', 'false') <> 'true' then
    return new;
  end if;

  email_local_part := split_part(coalesce(new.email, ''), '@', 1);

  resolved_family_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'family_name', ''),
    nullif(email_local_part, '') || '''s Family',
    'New Family'
  );

  resolved_display_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'display_name', ''),
    nullif(email_local_part, ''),
    'Admin'
  );

  insert into public.families (name, join_code)
  values (resolved_family_name, public.generate_join_code())
  returning id into new_family_id;

  insert into public.family_members (family_id, user_id, name, role, is_account_owner)
  values (new_family_id, new.id, resolved_display_name, 'admin', true);

  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Demo row caps. Same shape as _enforce_row_limit (migration 120) but
--    only counts households with demo_expires_at set; real households return
--    after one indexed lookup.
-- ---------------------------------------------------------------------
create or replace function public._enforce_demo_row_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max  integer := tg_argv[0]::integer;
  v_over boolean;
begin
  if not exists (
    select 1
      from public.families f
     where f.demo_expires_at is not null
       and f.id in (select n.family_id from new_rows n)
  ) then
    return null;
  end if;

  execute format(
    'select exists (
       select 1
         from %1$I.%2$I t
         join public.families f on f.id = t.family_id
        where f.demo_expires_at is not null
          and t.family_id in (select n.family_id from new_rows n)
        group by t.family_id
       having count(*) > $1
     )',
    tg_table_schema, tg_table_name
  )
  into v_over
  using v_max;

  if v_over then
    raise exception 'The demo is full. Reset it to keep going.' using errcode = '54000';
  end if;
  return null;
end;
$$;

revoke all on function public._enforce_demo_row_limit() from public, anon, authenticated;

create trigger transactions_demo_limit
  after insert on public.transactions
  referencing new table as new_rows
  for each statement
  execute function public._enforce_demo_row_limit('300');

create trigger auto_organize_runs_demo_limit
  after insert on public.auto_organize_runs
  referencing new table as new_rows
  for each statement
  execute function public._enforce_demo_row_limit('300');

create trigger buckets_demo_limit
  after insert on public.buckets
  referencing new table as new_rows
  for each statement
  execute function public._enforce_demo_row_limit('50');

create trigger accounts_demo_limit
  after insert on public.accounts
  referencing new table as new_rows
  for each statement
  execute function public._enforce_demo_row_limit('10');

create trigger auto_organizes_demo_limit
  after insert on public.auto_organizes
  referencing new table as new_rows
  for each statement
  execute function public._enforce_demo_row_limit('10');

create trigger family_members_demo_limit
  after insert on public.family_members
  referencing new table as new_rows
  for each statement
  execute function public._enforce_demo_row_limit('10');

create trigger bitcoin_entries_demo_limit
  after insert on public.bitcoin_entries
  referencing new table as new_rows
  for each statement
  execute function public._enforce_demo_row_limit('50');

create trigger plan_lines_demo_limit
  after insert on public.plan_lines
  referencing new table as new_rows
  for each statement
  execute function public._enforce_demo_row_limit('100');

-- ---------------------------------------------------------------------
-- 4. Per-IP throttle for start_demo (rate_limit_rules, migration 93).
--    Reset counts as a new demo, so leave room for a few.
-- ---------------------------------------------------------------------
insert into public.rate_limit_rules (endpoint, max_hits, window_seconds)
values ('start_demo', 6, 3600)
on conflict (endpoint) do nothing;

-- ---------------------------------------------------------------------
-- 5. start_demo(): build the caller's demo household.
--
-- Guards (the caller can only ever start their own):
--   * auth.uid() is the only identity used; no caller-supplied ids.
--   * Only anonymous users (auth.users.is_anonymous, which clients cannot
--     write). Real accounts are refused, household or not.
--   * Idempotent: an existing demo membership is returned untouched.
--   * Throttled per IP, and refused while 100 demos are live (serialized by
--     an advisory lock so a burst cannot overshoot).
--
-- The household mirrors the marketing screenshots (scripts/seed/
-- pwaScreenshots.ts, pwaPlan.ts, pwaFeatureShots.ts): it is the middle of a
-- pay period, a paycheck has just landed in Unbucketed, and the Payday rule
-- linked to the Plan is one tap from filling every bucket.
-- ---------------------------------------------------------------------
create or replace function public.start_demo(p_timezone text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_anonymous boolean;
  v_allowed boolean;
  v_member_id uuid;
  v_family_id uuid;
  v_timezone text := 'UTC';
  v_partner_id uuid;
  v_sam_id uuid;
  v_mia_id uuid;
  v_bucket_id uuid;
  v_bucket_ids jsonb := '{}'::jsonb;
  v_home_group uuid;
  v_fun_group uuid;
  v_payday_id uuid;
  v_fun_rule_id uuid;
  v_tx uuid;
  v_tx_ids uuid[] := '{}';
  v_tx_ages interval[] := '{}';
  v_line record;
  v_i integer;
  v_bucket record;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  -- Locking the user row serializes concurrent calls for one visitor.
  select coalesce(is_anonymous, false)
    into v_anonymous
    from auth.users
   where id = uid
     for update;
  if not coalesce(v_anonymous, false) then
    raise exception 'Demo is for anonymous sessions only' using errcode = '42501';
  end if;

  select id into v_member_id from public.family_members where user_id = uid;
  if found then
    return v_member_id;
  end if;

  -- Per-IP throttle (same check as pre_auth_rate_limit, with an honest
  -- message for an hour-long window). Fail-open on infrastructure errors.
  begin
    v_allowed := public.check_pre_auth_rate_limit(
      'start_demo',
      public.pre_auth_client_ip(
        coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb)
      )
    );
  exception when others then
    raise warning 'start_demo rate limit fail-open: %', sqlerrm;
    v_allowed := true;
  end;
  if not v_allowed then
    raise exception 'Too many demos from this network. Try again in an hour.' using errcode = '54000';
  end if;

  perform pg_advisory_xact_lock(hashtext('public.start_demo'));
  if (select count(*) from public.families where demo_expires_at > now()) >= 100 then
    raise exception 'The demo is busy right now. Try again later.' using errcode = '54000';
  end if;

  if p_timezone is not null
     and exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    v_timezone := p_timezone;
  end if;

  -- Household and people. Only the admin signs in; the others are rows the
  -- admin can give to and see, like members who haven't set up a device yet.
  insert into public.families (name, join_code, timezone, demo_expires_at)
  values ('Demo household', public.generate_join_code(), v_timezone, now() + interval '2 days')
  returning id into v_family_id;

  insert into public.family_members (family_id, user_id, name, role, is_account_owner)
  values (v_family_id, uid, 'Jordan', 'admin', true)
  returning id into v_member_id;

  insert into public.family_members (family_id, name, role)
  values (v_family_id, 'Alex', 'member')
  returning id into v_partner_id;
  insert into public.family_members (family_id, name, role)
  values (v_family_id, 'Sam', 'child')
  returning id into v_sam_id;
  insert into public.family_members (family_id, name, role)
  values (v_family_id, 'Mia', 'child')
  returning id into v_mia_id;

  -- Money: checking and a credit card. Cash 6,900 − card 640 = 6,260 =
  -- buckets 3,175 + kids 65 + a 3,020 paycheck waiting in Unbucketed.
  perform public.add_manual_account(6900, 'Checking', 'cash');
  perform public.add_manual_account(640, 'Visa', 'card');

  -- Buckets, filled from Unbucketed through move_money (two weeks ago).
  for v_bucket in
    select * from (values
      (1, '🛒 Groceries', 450::numeric),
      (2, '🏠 Rent', 1800),
      (3, '⚡ Utilities', 180),
      (4, '🎉 Fun', 140),
      (5, '✈️ Travel', 330),
      (6, '🎁 Gifts', 75),
      (7, '🚗 Transportation', 200)
    ) as b(ord, name, amount)
    order by ord
  loop
    insert into public.buckets (family_id, name, allocated_amount)
    values (v_family_id, v_bucket.name, 0)
    returning id into v_bucket_id;
    v_bucket_ids := v_bucket_ids || jsonb_build_object(v_bucket.name, v_bucket_id);

    v_tx := public.move_money(null, v_bucket_id, v_bucket.amount, 'Set aside for ' || v_bucket.name);
    v_tx_ids := v_tx_ids || v_tx;
    v_tx_ages := v_tx_ages || (interval '14 days' - v_bucket.ord * interval '2 minutes');
  end loop;

  -- A week of life: allowances, a trip that needed more, pizza night.
  v_tx := public.give_money(v_sam_id, 40, 'Allowance');
  v_tx_ids := v_tx_ids || v_tx;
  v_tx_ages := v_tx_ages || interval '7 days 2 hours';
  v_tx := public.give_money(v_mia_id, 25, 'Allowance');
  v_tx_ids := v_tx_ids || v_tx;
  v_tx_ages := v_tx_ages || interval '7 days 1 hour';
  v_tx := public.move_money(
    (v_bucket_ids ->> '🎉 Fun')::uuid, (v_bucket_ids ->> '✈️ Travel')::uuid, 20, 'Beach house deposit'
  );
  v_tx_ids := v_tx_ids || v_tx;
  v_tx_ages := v_tx_ages || interval '3 days 5 hours';
  v_tx := public.move_money(
    (v_bucket_ids ->> '🛒 Groceries')::uuid, (v_bucket_ids ->> '🎉 Fun')::uuid, 40, 'Pizza night'
  );
  v_tx_ids := v_tx_ids || v_tx;
  v_tx_ages := v_tx_ages || interval '1 day 3 hours';

  -- Every move above ran at now(); spread them back over two weeks, in order.
  for v_i in 1 .. array_length(v_tx_ids, 1) loop
    update public.transactions
       set created_at = now() - v_tx_ages[v_i]
     where id = v_tx_ids[v_i];
  end loop;

  -- Groups (Jordan's layout; visual only).
  v_home_group := public.create_bucket_group('Home');
  v_fun_group := public.create_bucket_group('Fun');
  perform public.save_bucket_layout(jsonb_build_array(
    jsonb_build_object('group_id', v_home_group, 'bucket_ids', jsonb_build_array(
      v_bucket_ids -> '🏠 Rent', v_bucket_ids -> '⚡ Utilities',
      v_bucket_ids -> '🛒 Groceries', v_bucket_ids -> '🚗 Transportation')),
    jsonb_build_object('group_id', v_fun_group, 'bucket_ids', jsonb_build_array(
      v_bucket_ids -> '🎉 Fun', v_bucket_ids -> '✈️ Travel', v_bucket_ids -> '🎁 Gifts')),
    jsonb_build_object('group_id', null, 'bucket_ids', '[]'::jsonb)
  ));

  -- Auto-bucket: Payday on the 1st and 15th (linked to the Plan below, which
  -- sets its amounts) and Fun money every week.
  insert into public.auto_organizes (
    family_id, created_by_member_id, name, auto_organize_type, days_of_month, auto_organize_kind
  ) values (
    v_family_id, v_member_id, 'Payday', 'monthly', array[1, 15], 'organize'
  )
  returning id into v_payday_id;

  insert into public.auto_organizes (
    family_id, created_by_member_id, name, auto_organize_type,
    start_date, interval_count, interval_unit, auto_organize_kind
  ) values (
    v_family_id, v_member_id, 'Fun money', 'interval',
    date_trunc('week', (now() at time zone v_timezone))::date, 1, 'week', 'organize'
  )
  returning id into v_fun_rule_id;

  insert into public.auto_organize_lines (auto_organize_id, bucket_id, amount, sort_order)
  values
    (v_fun_rule_id, (v_bucket_ids ->> '🎉 Fun')::uuid, 30, 0),
    (v_fun_rule_id, (v_bucket_ids ->> '✈️ Travel')::uuid, 50, 1);

  -- Plan: $102,000 a year gross, every dollar assigned (Unplanned $0.00).
  perform public.add_plan_line('income', 'year', 6800000, null, 'Jordan’s pay');
  perform public.add_plan_line('income', 'year', 3400000, null, 'Alex’s pay');

  -- The first income brought the starter Withheld lines; give them amounts.
  for v_line in
    select id, name from public.plan_lines
     where family_id = v_family_id and section = 'withheld'
  loop
    if v_line.name = '401(k)' then
      perform public.set_plan_line_amount(v_line.id, 'percent', null, 500);
    else
      perform public.set_plan_line_amount(v_line.id, 'month', case v_line.name
        when 'Federal income tax' then 76000
        when 'State income tax' then 30000
        when 'Social Security' then 52700
        when 'Medicare' then 12325
        when 'Medical insurance' then 28975
        when 'Dental insurance' then 2800
        when 'Vision insurance' then 700
        else 0
      end, null);
    end if;
  end loop;

  perform public.add_plan_line('bills', 'month', 7000, null, 'Internet', null, 'autopay');
  perform public.add_plan_line('bills', 'month', 9500, null, 'Phone', null, 'autopay');
  perform public.add_plan_line('bills', 'month', 14000, null, 'Car insurance', null, 'autopay');
  perform public.add_plan_line('bills', 'month', 4500, null, 'Life insurance', null, 'autopay');
  perform public.add_plan_line('bills', 'month', 3200, null, 'Streaming', null, 'bill_pay');

  perform public.add_plan_line('buckets', 'month', 265000, null, null, (v_bucket_ids ->> '🏠 Rent')::uuid);
  perform public.add_plan_line('buckets', 'month', 110000, null, null, (v_bucket_ids ->> '🛒 Groceries')::uuid);
  perform public.add_plan_line('buckets', 'month', 26000, null, null, (v_bucket_ids ->> '⚡ Utilities')::uuid);
  perform public.add_plan_line('buckets', 'month', 42000, null, null, (v_bucket_ids ->> '🚗 Transportation')::uuid);
  perform public.add_plan_line('buckets', 'month', 30000, null, null, (v_bucket_ids ->> '🎉 Fun')::uuid);
  perform public.add_plan_line('buckets', 'month', 15000, null, null, (v_bucket_ids ->> '🎁 Gifts')::uuid);
  perform public.add_plan_line('buckets', 'month', 77800, null, null, (v_bucket_ids ->> '✈️ Travel')::uuid);

  perform public.set_plan_notes(
    'Rent, internet, phone and both insurances autopay from checking.' || chr(10) ||
    'Car insurance renews in March.' || chr(10) ||
    'The will and the life insurance policy are in the fire safe.'
  );

  perform public.link_plan_rule(v_payday_id);

  return v_member_id;
end;
$$;

revoke all on function public.start_demo(text) from public, anon;
grant execute on function public.start_demo(text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 6. end_demo(): the demo's Reset. Deletes the caller's demo household and
--    their anonymous user now, instead of letting it hold a slot until it
--    expires. Refuses for any real household.
-- ---------------------------------------------------------------------
create or replace function public._delete_demo_families(p_family_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Rules first: auto_organize_lines and auto_organizes.destination_bucket_id
  -- reference buckets ON DELETE RESTRICT, and plans reference rules.
  delete from public.plans
   where family_id = any (p_family_ids);
  delete from public.auto_organizes
   where family_id = any (p_family_ids);
  delete from public.families
   where id = any (p_family_ids)
     and demo_expires_at is not null;
end;
$$;

revoke all on function public._delete_demo_families(uuid[]) from public, anon, authenticated;

create or replace function public.end_demo()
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
     and f.demo_expires_at is not null;
  if v_family_id is null then
    raise exception 'Not a demo household' using errcode = '42501';
  end if;

  perform public._delete_demo_families(array[v_family_id]);
  delete from auth.users where id = uid and is_anonymous;
end;
$$;

revoke all on function public.end_demo() from public, anon;
grant execute on function public.end_demo() to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 7. Hourly cleanup: expired demos, then anonymous users with no household
--    (expired, reset, or signed in but never started one) after an hour.
-- ---------------------------------------------------------------------
create or replace function public.cleanup_demo_households()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_families uuid[] := array(
    select id from public.families
     where demo_expires_at is not null
       and demo_expires_at <= now()
  );
  v_users uuid[] := array(
    select fm.user_id from public.family_members fm
     where fm.family_id = any (v_families)
       and fm.user_id is not null
  );
begin
  perform public._delete_demo_families(v_families);
  delete from auth.users where id = any (v_users) and is_anonymous;

  delete from auth.users u
   where u.is_anonymous
     and u.created_at < now() - interval '1 hour'
     and not exists (select 1 from public.family_members fm where fm.user_id = u.id);
end;
$$;

revoke all on function public.cleanup_demo_households() from public, anon, authenticated;
grant execute on function public.cleanup_demo_households() to service_role;

select cron.schedule(
  'cleanup-demo-households',
  '23 * * * *',
  $$ select public.cleanup_demo_households(); $$
);
