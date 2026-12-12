-- =====================================================================
-- Plan drafts (docs/PLAN.md § Drafts): proposed numbers laid over the plan.
--
--   plans.draft_started_at   set while the household has a draft open
--   plan_draft_lines         one proposed amount per changed line
--
-- A draft holds numbers only (a line's unit and amount). Nothing in it
-- touches plan_lines, or the Auto-bucket rule the plan feeds, until
-- apply_plan_draft writes every change in one statement.
--
-- Security model (see SECURITY WARNING in 00000000000000_initial_schema.sql):
--   * Read: RLS, family-scoped, adults only, like plan_lines.
--   * Write: no client table privileges. The draft RPCs below take an adult
--     (admin or shared member, never a child) through _plan_adult_family(),
--     take the plan lock first like every plan RPC, and validate every value
--     with _plan_check_amount. This is the only way a shared member changes
--     the plan's numbers; everything else on the plan stays admin-only.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

alter table public.plans
  add column draft_started_at timestamptz;

comment on column public.plans.draft_started_at is
  'When the household''s open draft started; null when there is none (docs/PLAN.md § Drafts).';

-- Target for plan_draft_lines' composite FK: a draft line can only ever point
-- at a line of its own plan.
alter table public.plan_lines
  add constraint plan_lines_id_plan_unique unique (id, plan_id);

create table public.plan_draft_lines (
  line_id      uuid primary key,
  family_id    uuid not null,
  plan_id      uuid not null,
  unit         text not null
    check (unit in ('week', 'two_weeks', 'twice_month', 'month', 'year', 'percent')),
  amount_cents bigint
    check (amount_cents between 0 and 99999999999),
  percent_bp   integer
    check (percent_bp between 0 and 10000),
  updated_at   timestamptz not null default now(),

  constraint plan_draft_lines_plan_family_fk
    foreign key (plan_id, family_id) references public.plans (id, family_id) on delete cascade,
  -- deleting a line drops its draft change with it
  constraint plan_draft_lines_line_plan_fk
    foreign key (line_id, plan_id) references public.plan_lines (id, plan_id) on delete cascade,
  constraint plan_draft_lines_amount_matches_unit check (
    (unit = 'percent' and percent_bp is not null and amount_cents is null)
    or (unit <> 'percent' and amount_cents is not null and percent_bp is null)
  )
);

create index plan_draft_lines_plan_idx on public.plan_draft_lines (plan_id);
create index plan_draft_lines_family_idx on public.plan_draft_lines (family_id);

comment on table public.plan_draft_lines is
  'A household draft''s proposed amount for one plan line (docs/PLAN.md § Drafts).';

alter table public.plan_draft_lines enable row level security;

create policy plan_draft_lines_select_adults on public.plan_draft_lines
  for select to authenticated
  using (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));

revoke all on public.plan_draft_lines from public, anon, authenticated;
grant select on public.plan_draft_lines to authenticated;
grant all on public.plan_draft_lines to service_role;

alter publication supabase_realtime add table public.plan_draft_lines;
alter table public.plan_draft_lines replica identity full;

-- Household limit (migration 120). One row per plan line at most, and a plan
-- holds up to 300 lines, so this is never reached in practice.
create trigger plan_draft_lines_limit
  after insert on public.plan_draft_lines
  referencing new table as new_rows
  for each statement
  execute function public._enforce_row_limit('family_id', '300', 'A plan draft can have up to 300 changes.');

-- ---------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------

-- The caller's family, if the caller is an adult (admin or shared member).
create or replace function public._plan_adult_family()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_family uuid := public.auth_family_id();
begin
  if public.auth_member_id() is null or v_family is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if public.auth_role() is distinct from 'admin' and public.auth_role() is distinct from 'member' then
    raise exception 'only adults can change a plan draft' using errcode = '42501';
  end if;
  return v_family;
end;
$$;

-- Whether two stored amounts are the same number on the plan: the same
-- percent, or money that comes to the same yearly amount ($100 a month is
-- $1,200 a year). Mirrors samePlanAmount in src/lib/planDraft.ts.
create or replace function public._plan_same_amount(
  p_unit_a text, p_cents_a bigint, p_bp_a integer,
  p_unit_b text, p_cents_b bigint, p_bp_b integer
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_unit_a = 'percent' or p_unit_b = 'percent' then
      p_unit_a = p_unit_b and p_bp_a is not distinct from p_bp_b
    else
      coalesce(p_cents_a, 0)::numeric * public.plan_periods(p_unit_a)
        = coalesce(p_cents_b, 0)::numeric * public.plan_periods(p_unit_b)
  end;
$$;

-- ---------------------------------------------------------------------
-- start_plan_draft(): opens the household's draft; a no-op if one is open.
-- ---------------------------------------------------------------------
create or replace function public.start_plan_draft()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid := public._plan_adult_family();
  v_plan   uuid := public._plan_lock(v_family);
begin
  update public.plans
     set draft_started_at = now()
   where id = v_plan and draft_started_at is null;
end;
$$;

-- ---------------------------------------------------------------------
-- set_plan_draft_amount(line, unit, cents | bp)
-- A cell typed in a draft. A number equal to the plan's takes the line out
-- of the draft. Opens the draft if none is (the other phone may have just
-- applied or discarded it).
-- ---------------------------------------------------------------------
create or replace function public.set_plan_draft_amount(
  p_line_id uuid,
  p_unit text,
  p_amount_cents bigint default null,
  p_percent_bp integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid := public._plan_adult_family();
  v_plan   uuid := public._plan_lock(v_family);
  v_line   public.plan_lines%rowtype;
begin
  select * into v_line
    from public.plan_lines
   where id = p_line_id and plan_id = v_plan;
  if not found then
    raise exception 'line not found' using errcode = '42501';
  end if;

  perform public._plan_check_amount(v_line.section, p_unit, p_amount_cents, p_percent_bp);

  update public.plans
     set draft_started_at = now()
   where id = v_plan and draft_started_at is null;

  if public._plan_same_amount(v_line.unit, v_line.amount_cents, v_line.percent_bp,
                              p_unit, p_amount_cents, p_percent_bp) then
    delete from public.plan_draft_lines where line_id = p_line_id;
    return;
  end if;

  insert into public.plan_draft_lines (line_id, family_id, plan_id, unit, amount_cents, percent_bp)
  values (p_line_id, v_family, v_plan, p_unit,
          case when p_unit = 'percent' then null else p_amount_cents end,
          case when p_unit = 'percent' then p_percent_bp else null end)
  on conflict (line_id) do update
     set unit = excluded.unit,
         amount_cents = excluded.amount_cents,
         percent_bp = excluded.percent_bp,
         updated_at = now();
end;
$$;

-- ---------------------------------------------------------------------
-- discard_plan_draft(): ends the draft; the plan is untouched.
-- ---------------------------------------------------------------------
create or replace function public.discard_plan_draft()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid := public._plan_adult_family();
  v_plan   uuid := public._plan_lock(v_family);
begin
  delete from public.plan_draft_lines where plan_id = v_plan;
  update public.plans
     set draft_started_at = null
   where id = v_plan and draft_started_at is not null;
end;
$$;

-- ---------------------------------------------------------------------
-- apply_plan_draft(changes)
-- Writes every change to the plan in one statement (so the linked
-- Auto-bucket rule syncs once) and ends the draft.
--
-- What you saw is what applies: p_changes is the list the review sheet
-- showed, one object per change:
--   { line_id, plan_unit, plan_amount_cents, plan_percent_bp,
--     draft_unit, draft_amount_cents, draft_percent_bp }
-- If it isn't exactly the draft's changes against the plan as it is now
-- (the other phone typed, or a plan number moved), nothing is written and
-- the call fails with 55000 (not 40001, which servers may retry on their own).
-- ---------------------------------------------------------------------
create or replace function public.apply_plan_draft(p_changes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid := public._plan_adult_family();
  v_plan   uuid := public._plan_lock(v_family);
  v_stale  boolean;
begin
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' then
    raise exception 'changes must be a list' using errcode = '22023';
  end if;
  if not exists (select 1 from public.plans where id = v_plan and draft_started_at is not null) then
    raise exception 'the draft changed' using errcode = '55000';
  end if;

  with sent as (
    select *
      from jsonb_to_recordset(p_changes) as x(
        line_id uuid,
        plan_unit text, plan_amount_cents bigint, plan_percent_bp integer,
        draft_unit text, draft_amount_cents bigint, draft_percent_bp integer)
  ),
  current_changes as (
    select l.id as line_id,
           l.unit as plan_unit, l.amount_cents as plan_amount_cents, l.percent_bp as plan_percent_bp,
           d.unit as draft_unit, d.amount_cents as draft_amount_cents, d.percent_bp as draft_percent_bp
      from public.plan_draft_lines d
      join public.plan_lines l on l.id = d.line_id and l.plan_id = v_plan
     where d.plan_id = v_plan
       and not public._plan_same_amount(l.unit, l.amount_cents, l.percent_bp,
                                        d.unit, d.amount_cents, d.percent_bp)
  )
  select exists (select * from sent except all select * from current_changes)
      or exists (select * from current_changes except all select * from sent)
    into v_stale;

  if v_stale then
    raise exception 'the draft changed' using errcode = '55000';
  end if;

  update public.plan_lines l
     set unit = d.unit,
         amount_cents = d.amount_cents,
         percent_bp = d.percent_bp,
         updated_at = now()
    from public.plan_draft_lines d
   where d.line_id = l.id
     and d.plan_id = v_plan
     and l.plan_id = v_plan
     and not public._plan_same_amount(l.unit, l.amount_cents, l.percent_bp,
                                      d.unit, d.amount_cents, d.percent_bp);

  delete from public.plan_draft_lines where plan_id = v_plan;
  update public.plans
     set draft_started_at = null,
         updated_at = now()
   where id = v_plan;
end;
$$;

-- ---------------------------------------------------------------------
-- set_plan_line_amount: while a draft is open, the plan's numbers change
-- only by applying it. A phone that hasn't seen the draft yet (or an older
-- app) gets 55000 and puts the number in the draft instead.
-- ---------------------------------------------------------------------
create or replace function public.set_plan_line_amount(
  p_line_id uuid,
  p_unit text,
  p_amount_cents bigint default null,
  p_percent_bp integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family  uuid := public._plan_admin_family();
  v_plan    uuid := public._plan_lock(v_family);
  v_section text;
begin
  if exists (select 1 from public.plans where id = v_plan and draft_started_at is not null) then
    raise exception 'A draft is open: change the numbers there.' using errcode = '55000';
  end if;

  select section into v_section
    from public.plan_lines
   where id = p_line_id and plan_id = v_plan
     for update;
  if not found then
    raise exception 'line not found' using errcode = '42501';
  end if;

  perform public._plan_check_amount(v_section, p_unit, p_amount_cents, p_percent_bp);

  update public.plan_lines
     set unit = p_unit,
         amount_cents = case when p_unit = 'percent' then null else p_amount_cents end,
         percent_bp = case when p_unit = 'percent' then p_percent_bp else null end,
         updated_at = now()
   where id = p_line_id;

  update public.plans set updated_at = now() where id = v_plan;
end;
$$;

-- ---------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------
revoke all on function public.start_plan_draft() from public, anon;
revoke all on function public.set_plan_draft_amount(uuid, text, bigint, integer) from public, anon;
revoke all on function public.discard_plan_draft() from public, anon;
revoke all on function public.apply_plan_draft(jsonb) from public, anon;

grant execute on function public.start_plan_draft() to authenticated, service_role;
grant execute on function public.set_plan_draft_amount(uuid, text, bigint, integer) to authenticated, service_role;
grant execute on function public.discard_plan_draft() to authenticated, service_role;
grant execute on function public.apply_plan_draft(jsonb) to authenticated, service_role;

revoke all on function public._plan_adult_family() from public, anon, authenticated;
revoke all on function public._plan_same_amount(text, bigint, integer, text, bigint, integer) from public, anon, authenticated;
grant execute on function public._plan_adult_family() to service_role;
grant execute on function public._plan_same_amount(text, bigint, integer, text, bigint, integer) to service_role;

-- ---------------------------------------------------------------------
-- The household export (migrations 128, 130) includes an open draft.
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
             || jsonb_build_object('draft_lines', coalesce((
                  select jsonb_agg(to_jsonb(d) - 'family_id' - 'plan_id' order by d.updated_at)
                    from public.plan_draft_lines d
                   where d.plan_id = p.id
                ), '[]'::jsonb))
        from public.plans p
       where p.family_id = v_family_id
       limit 1
    ),
    'bitcoin_entries', coalesce((
      select jsonb_agg(to_jsonb(e) - 'family_id' order by e.purchased_on)
        from public.bitcoin_entries e
       where e.family_id = v_family_id
    ), '[]'::jsonb),
    'gift_budgets', coalesce((
      select jsonb_agg(
               (to_jsonb(g) - 'family_id')
               || jsonb_build_object('people', coalesce((
                    select jsonb_agg(
                             (to_jsonb(p) - 'family_id' - 'budget_id')
                             || jsonb_build_object('gifts', coalesce((
                                  select jsonb_agg(to_jsonb(i) - 'family_id' - 'person_id'
                                                   order by i.sort_order, i.created_at)
                                    from public.gift_budget_items i
                                   where i.person_id = p.id
                                ), '[]'::jsonb))
                             order by p.sort_order, p.created_at)
                      from public.gift_budget_people p
                     where p.budget_id = g.id
                  ), '[]'::jsonb))
               order by g.sort_order, g.created_at)
        from public.gift_budgets g
       where g.family_id = v_family_id
    ), '[]'::jsonb)
  );
end;
$$;
