-- =====================================================================
-- Gift budgets (docs/GIFT_BUDGETS.md), gated in the UI by the
-- 'gift_budgets' feature flag.
--
--   gift_budgets        one per occasion ("Christmas 2026"), optionally tied
--                       to the household bucket its money is saved in
--   gift_budget_people  a person or group with a budget
--   gift_budget_items   the gifts: name, tag # (written on the wrapped
--                       present), price in integer cents, status
--
-- Security model (see SECURITY WARNING in 00000000000000_initial_schema.sql):
--   * Adults (admin + shared member) of the family read and write all three
--     tables through RLS. Children get nothing: the list is a secret from them.
--   * Composite foreign keys keep every reference inside one family. A
--     budget's bucket must also be a household (not a kid's) bucket.
--   * Nothing here moves money, so plain table writes (no RPCs).
-- =====================================================================

create table public.gift_budgets (
  id                uuid primary key default gen_random_uuid(),
  family_id         uuid not null references public.families(id) on delete cascade,
  name              text not null
    check (char_length(name) between 1 and 40
           and name ~ '[^[:space:]​-‍⁠﻿]'),
  bucket_id         uuid,
  sales_tax_percent numeric(5,3) not null default 0
    check (sales_tax_percent >= 0 and sales_tax_percent <= 25),
  sort_order        integer not null default 0 check (sort_order >= 0),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint gift_budgets_id_family_unique unique (id, family_id),
  constraint gift_budgets_bucket_same_family_fk
    foreign key (bucket_id, family_id)
    references public.buckets (id, family_id)
    on delete set null (bucket_id)
);

create table public.gift_budget_people (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null,
  budget_id    uuid not null,
  name         text not null
    check (char_length(name) between 1 and 40
           and name ~ '[^[:space:]​-‍⁠﻿]'),
  budget_cents bigint not null default 0
    check (budget_cents between 0 and 99999999999),
  sort_order   integer not null default 0 check (sort_order >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint gift_budget_people_id_family_unique unique (id, family_id),
  constraint gift_budget_people_budget_family_fk
    foreign key (budget_id, family_id)
    references public.gift_budgets (id, family_id)
    on delete cascade
);

create table public.gift_budget_items (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null,
  person_id   uuid not null,
  name        text not null
    check (char_length(name) between 1 and 80
           and name ~ '[^[:space:]​-‍⁠﻿]'),
  tag         text
    check (tag is null or (char_length(tag) between 1 and 8
                           and tag ~ '[^[:space:]​-‍⁠﻿]')),
  price_cents bigint
    check (price_cents is null or price_cents between 0 and 99999999999),
  add_tax     boolean not null default true,
  status      text not null default 'bought'
    check (status in ('to_buy', 'ordered', 'bought', 'wrapped', 'return')),
  sort_order  integer not null default 0 check (sort_order >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint gift_budget_items_person_family_fk
    foreign key (person_id, family_id)
    references public.gift_budget_people (id, family_id)
    on delete cascade
);

create index gift_budgets_family_idx on public.gift_budgets (family_id, sort_order);
create index gift_budgets_bucket_idx on public.gift_budgets (bucket_id) where bucket_id is not null;
create index gift_budget_people_budget_idx on public.gift_budget_people (budget_id, sort_order);
create index gift_budget_people_family_idx on public.gift_budget_people (family_id);
create index gift_budget_items_person_idx on public.gift_budget_items (person_id, sort_order);
create index gift_budget_items_family_idx on public.gift_budget_items (family_id);

comment on table public.gift_budgets is 'Gift budgets for an occasion, per person (docs/GIFT_BUDGETS.md).';
comment on column public.gift_budget_items.tag is 'Tag # written on the wrapped present.';
comment on column public.gift_budget_items.price_cents is 'Price before sales tax, integer cents; null = not priced yet.';

-- ---------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------
create or replace function public.touch_gift_budget_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.touch_gift_budget_updated_at() from public, anon, authenticated;

create trigger gift_budgets_set_updated_at
  before update on public.gift_budgets
  for each row execute function public.touch_gift_budget_updated_at();
create trigger gift_budget_people_set_updated_at
  before update on public.gift_budget_people
  for each row execute function public.touch_gift_budget_updated_at();
create trigger gift_budget_items_set_updated_at
  before update on public.gift_budget_items
  for each row execute function public.touch_gift_budget_updated_at();

-- ---------------------------------------------------------------------
-- RLS: adults of the family read and write; children never see a row.
-- ---------------------------------------------------------------------
alter table public.gift_budgets enable row level security;
alter table public.gift_budget_people enable row level security;
alter table public.gift_budget_items enable row level security;

create policy gift_budgets_select_adults on public.gift_budgets
  for select to authenticated
  using (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));

-- The bucket, when set, must be one of the family's household buckets.
create policy gift_budgets_insert_adults on public.gift_budgets
  for insert to authenticated
  with check (
    family_id = public.auth_family_id()
    and public.auth_role() in ('admin', 'member')
    and (
      bucket_id is null
      or exists (
        select 1 from public.buckets b
         where b.id = bucket_id
           and b.family_id = public.auth_family_id()
           and b.owner_member_id is null
      )
    )
  );

create policy gift_budgets_update_adults on public.gift_budgets
  for update to authenticated
  using (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'))
  with check (
    family_id = public.auth_family_id()
    and public.auth_role() in ('admin', 'member')
    and (
      bucket_id is null
      or exists (
        select 1 from public.buckets b
         where b.id = bucket_id
           and b.family_id = public.auth_family_id()
           and b.owner_member_id is null
      )
    )
  );

create policy gift_budgets_delete_adults on public.gift_budgets
  for delete to authenticated
  using (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));

create policy gift_budget_people_select_adults on public.gift_budget_people
  for select to authenticated
  using (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));
create policy gift_budget_people_insert_adults on public.gift_budget_people
  for insert to authenticated
  with check (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));
create policy gift_budget_people_update_adults on public.gift_budget_people
  for update to authenticated
  using (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'))
  with check (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));
create policy gift_budget_people_delete_adults on public.gift_budget_people
  for delete to authenticated
  using (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));

create policy gift_budget_items_select_adults on public.gift_budget_items
  for select to authenticated
  using (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));
create policy gift_budget_items_insert_adults on public.gift_budget_items
  for insert to authenticated
  with check (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));
create policy gift_budget_items_update_adults on public.gift_budget_items
  for update to authenticated
  using (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'))
  with check (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));
create policy gift_budget_items_delete_adults on public.gift_budget_items
  for delete to authenticated
  using (family_id = public.auth_family_id() and public.auth_role() in ('admin', 'member'));

-- Raw-SQL tables don't inherit Supabase's automatic grants. No TRUNCATE
-- (it ignores RLS; see migration 109).
revoke all on public.gift_budgets, public.gift_budget_people, public.gift_budget_items
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.gift_budgets, public.gift_budget_people, public.gift_budget_items
  to authenticated;
grant all on public.gift_budgets, public.gift_budget_people, public.gift_budget_items
  to service_role;

-- Live on both phones (the Plan tab's channel). RLS applies to Realtime too,
-- so a child's socket never receives these rows.
alter publication supabase_realtime add table public.gift_budgets;
alter publication supabase_realtime add table public.gift_budget_people;
alter publication supabase_realtime add table public.gift_budget_items;
alter table public.gift_budgets replica identity full;
alter table public.gift_budget_people replica identity full;
alter table public.gift_budget_items replica identity full;

-- ---------------------------------------------------------------------
-- Household limits (migration 120): far above a real family's use.
-- ---------------------------------------------------------------------
create trigger gift_budgets_limit
  after insert on public.gift_budgets
  referencing new table as new_rows
  for each statement
  execute function public._enforce_row_limit('family_id', '20', 'A household can have up to 20 gift budgets.');

create trigger gift_budget_people_limit
  after insert on public.gift_budget_people
  referencing new table as new_rows
  for each statement
  execute function public._enforce_row_limit('family_id', '1000', 'A household can have up to 1,000 people on gift budgets.');

create trigger gift_budget_items_limit
  after insert on public.gift_budget_items
  referencing new table as new_rows
  for each statement
  execute function public._enforce_row_limit('family_id', '10000', 'A household can have up to 10,000 gifts.');

-- ---------------------------------------------------------------------
-- The household export (migration 128) includes gift budgets.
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

revoke all on function public.export_household_data() from public, anon;
grant execute on function public.export_household_data() to authenticated;
