-- Yesterday's (UTC) sign-ups, as
-- "households|email|google|apple|unconfirmed|members|live_demos": numbers
-- only, never who (that stays private in the Supabase dashboard).
--   households   real (non-demo) households created that day
--   email/google/apple  how each one's account owner signed up
--   unconfirmed  email households whose owner hasn't confirmed the address yet
--   members      logins added that day to real households, owners left out
--   live_demos   demo households open right now (start_demo caps them at 100)
-- Demos are counted live, not per day: ending a demo deletes it.
-- See docs/MAINTENANCE.md § Sign-up summary.
start transaction read only;

with day as (
  select (now() at time zone 'utc')::date - 1 as d
),
new_households as (
  select f.id,
         coalesce(u.raw_app_meta_data ->> 'provider', 'email') as provider,
         u.email_confirmed_at
    from public.families f
    cross join day
    left join public.family_members fm
      on fm.family_id = f.id and fm.is_account_owner
    left join auth.users u on u.id = fm.user_id
   where f.demo_expires_at is null
     and (f.created_at at time zone 'utc')::date = day.d
)
select (select count(*) from new_households) || '|' ||
       (select count(*) from new_households where provider = 'email') || '|' ||
       (select count(*) from new_households where provider = 'google') || '|' ||
       (select count(*) from new_households where provider = 'apple') || '|' ||
       (select count(*) from new_households
         where provider = 'email' and email_confirmed_at is null) || '|' ||
       (select count(*)
          from public.family_members fm
          join public.families f on f.id = fm.family_id
          cross join day
         where f.demo_expires_at is null
           and not fm.is_account_owner
           and (fm.created_at at time zone 'utc')::date = day.d) || '|' ||
       (select count(*) from public.families where demo_expires_at is not null);

commit;
