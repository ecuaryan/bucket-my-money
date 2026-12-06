# Demo households

"Try the demo" gives every visitor their own private, pre-filled household on
the real backend: same app, same SQL, no account. It stays in sync with the
product because it *is* the product; the only thing to maintain is the seed.

## How it works

1. The visitor signs in anonymously (Supabase anonymous sign-in).
2. The app calls `start_demo(p_timezone)`, which builds the household through
   the same RPCs the app uses (`add_manual_account`, `move_money`,
   `give_money`, `create_bucket_group`, `add_plan_line`, `link_plan_rule`, …).
3. `families.demo_expires_at` marks it as a demo (null for every real
   household) and is set 2 days out. Clients can read it, never write it.
4. `end_demo()` is the demo's Reset: it deletes the household and the
   anonymous user at once.
5. `cleanup_demo_households()` runs hourly (`pg_cron`, `cleanup-demo-households`)
   and deletes expired demos with their anonymous users, plus anonymous users
   more than an hour old with no household.

Isolation is the ordinary tenant model: each demo is its own `family_id`, so
two visitors never see each other's data.

## The seed

Mirrors the marketing screenshots (`scripts/seed/pwaScreenshots.ts`,
`pwaPlan.ts`, `pwaFeatureShots.ts`): Jordan (admin, the visitor), Alex, and
two kids; Checking and a Visa; seven grouped buckets with two weeks of
History; Auto-bucket rules; and a complete Plan linked to the Payday rule.

It opens mid pay period with a $3,020 paycheck sitting in Unbucketed, so the
first thing a visitor can do is tap **Run now** on Payday and watch every
bucket fill from the Plan.

**Keeping it working:** the seed calls real RPCs, so a schema or RPC change
that breaks it fails `tests/db/demo.test.ts` in CI (which also checks the
ledger identity and the Payday run). Update the seed with the change.

## Abuse and cost guards

Anonymous sign-in hands anyone a signed-in session, so every path is bounded:

| Guard | Where |
| --- | --- |
| Anonymous users never bootstrap a real household | `handle_new_user()` skips `is_anonymous`; `bootstrap_oauth_household()` requires Google/Apple |
| Only anonymous users can start a demo; real accounts are refused | `start_demo()` |
| 6 new demos per IP per hour | `rate_limit_rules` `start_demo` |
| At most 100 live demos (then "busy") | `start_demo()`, advisory-locked |
| Demo row caps: 300 transactions, 300 Auto-bucket runs, 50 buckets, 10 accounts, 10 rules, 10 members, 100 Plan lines, 50 Bitcoin entries | `_enforce_demo_row_limit()` |
| No Edge Function serves an anonymous caller (banks, PINs, passkeys, members) | `supabase/functions/_shared/demo.ts`, used by the shared caller checks and the Teller functions |
| Demos expire after 2 days; Reset frees a slot at once | `cleanup_demo_households()`, `end_demo()` |

Worst case is 100 full demos: a few hundred thousand small rows (tens of MB).
A typical demo is about 60 rows. Supabase also limits anonymous sign-ins per
IP (`[auth.rate_limit] anonymous_users`). If abuse shows up, the next lever is
CAPTCHA on sign-in (Cloudflare Turnstile is free).

## Hosted setup

Anonymous sign-in is an Auth setting, not a migration: turn it on in the
Supabase dashboard (Authentication → Sign In / Providers → Allow anonymous
sign-ins) when the demo UI ships. Local dev has it on in `supabase/config.toml`.
