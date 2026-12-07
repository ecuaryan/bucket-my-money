-- =====================================================================
-- History count and pages: check transaction visibility once per query,
-- not once per row.
--
-- The transactions SELECT policy and the transactions_client view both
-- filtered with transaction_visible_to_caller(id), a security definer
-- function that re-reads the row and the caller's membership for every row.
-- Nothing restricted the scan to the caller's household first, so every
-- History query ran it twice per transaction across all households. On local
-- Docker, with 16,000 transactions in one household and 40,000 in others, the
-- History total took 4.5 s for an admin and 9.1 s for a member (past the
-- 8 s request timeout).
--
-- caller_visible_transaction_ids() applies the same rules as
-- transaction_visible_to_caller, set-based: the caller is resolved once and
-- the bucket and member lookups become joins. The policy uses it through a
-- hashed subplan behind an indexed family filter, so a query costs one pass
-- over the caller's own household (about 15 ms at 16,000 rows, any role).
--
-- The view keeps only the household filter: it is security_invoker, so the
-- table policy already applies the role rules to every read through it.
--
-- transaction_visible_to_caller stays for single-row checks
-- (update_transaction_note, client_float_balance_*). The two must agree;
-- tests/db/transactions.test.ts checks them against each other for every role.
-- =====================================================================

create or replace function public.caller_visible_transaction_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (
    select fm.family_id, fm.role, fm.id as member_id
      from public.family_members fm
     where fm.user_id = auth.uid()
     limit 1
  ),
  tx as (
    select
      t.id,
      t.type,
      c.role,
      -- child: the row names them, or touches one of their buckets.
      coalesce(
        t.from_member_id = c.member_id
          or t.to_member_id = c.member_id
          or bf.owner_member_id = c.member_id
          or bt.owner_member_id = c.member_id,
        false
      ) as child_party,
      -- bucket_move_is_child_internal: a child moving within their own buckets.
      coalesce(
        fmf.family_id = c.family_id
          and fmf.role = 'child'
          and (t.from_bucket_id is null or bf.owner_member_id = t.from_member_id)
          and (t.to_bucket_id is null or bt.owner_member_id = t.from_member_id),
        false
      ) as child_internal,
      -- bucket_visible_to_adults, for each bucket the move names.
      coalesce(
        (
          t.from_bucket_id is null
          or (
            bf.family_id = c.family_id
            and (bf.owner_member_id is null or bfo.role in ('admin', 'member'))
          )
        )
        and (
          t.to_bucket_id is null
          or (
            bt.family_id = c.family_id
            and (bt.owner_member_id is null or bto.role in ('admin', 'member'))
          )
        ),
        false
      ) as adult_buckets
      from caller c
      join public.transactions t on t.family_id = c.family_id
      left join public.family_members fmf on fmf.id = t.from_member_id
      left join public.buckets bf on bf.id = t.from_bucket_id
      left join public.family_members bfo on bfo.id = bf.owner_member_id
      left join public.buckets bt on bt.id = t.to_bucket_id
      left join public.family_members bto on bto.id = bt.owner_member_id
  )
  select tx.id
    from tx
   where (
          tx.role = 'admin'
          and (
            tx.type = 'give'
            or (tx.type = 'bucket_move' and not tx.child_internal)
          )
        )
      or (
          tx.role = 'member'
          and (
            tx.type = 'give'
            or (
              tx.type = 'bucket_move'
              and not tx.child_internal
              and tx.adult_buckets
            )
          )
        )
      or (tx.role = 'child' and tx.child_party);
$$;

revoke all on function public.caller_visible_transaction_ids() from public, anon;
grant execute on function public.caller_visible_transaction_ids() to authenticated, service_role;

drop policy if exists "transactions_select_role_scoped" on public.transactions;

create policy "transactions_select_role_scoped"
  on public.transactions
  for select
  using (
    family_id = (select public.auth_family_id())
    and id in (select public.caller_visible_transaction_ids())
  );

create or replace view public.transactions_client
with (security_invoker = true)
as
select
  t.id,
  t.family_id,
  t.type,
  t.amount,
  t.from_bucket_id,
  t.to_bucket_id,
  t.from_member_id,
  t.to_member_id,
  t.from_bucket_name,
  t.to_bucket_name,
  t.from_bucket_balance_before,
  t.from_bucket_balance_after,
  t.to_bucket_balance_before,
  t.to_bucket_balance_after,
  t.from_member_name,
  t.to_member_name,
  t.initiated_by_member_id,
  t.initiated_by_member_name,
  t.from_member_balance_before,
  t.from_member_balance_after,
  t.to_member_balance_before,
  t.to_member_balance_after,
  public.client_float_balance_before(t.id)::numeric(14, 2) as float_balance_before,
  public.client_float_balance_after(t.id)::numeric(14, 2) as float_balance_after,
  t.note,
  t.created_at,
  t.auto_organize_run_id,
  r.trigger as auto_organize_run_trigger,
  ao.auto_organize_kind
from public.transactions t
left join public.auto_organize_runs r on r.id = t.auto_organize_run_id
left join public.auto_organizes ao on ao.id = r.auto_organize_id
where t.family_id = (select public.auth_family_id());

comment on view public.transactions_client is
  'Authenticated SELECT surface for History. security_invoker view: row visibility comes from '
  'the transactions SELECT policy (caller_visible_transaction_ids). Float snapshots redacted for '
  'child role via client_float_balance_* helpers; float columns are not granted on transactions.';
