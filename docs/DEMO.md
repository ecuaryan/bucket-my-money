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

## In the app

`/demo` is the entry point (`src/features/demo/`, `src/lib/demoMode.ts`,
`src/lib/demo.ts`). Demo mode is decided once per page load (`IS_DEMO`),
before the Supabase client is created:

- Opening `/demo` marks the tab as a demo tab (sessionStorage), so reloads
  and in-app navigation stay in the demo. Leaving it clears the flag.
- The demo session is kept in localStorage under its own key
  (`bucketmymoney-demo-auth`), separate from a real sign-in, so a visitor who
  comes back to `/demo` resumes their demo until it expires.
- None of the real-session protections apply to a demo (it holds no real
  data): no 60-second background sign-out, privacy shield, PIN gate, or
  remembered device member.
- No Realtime subscriptions (`usePostgresChanges`), so demos never use the
  free tier's Realtime connections. Every screen still refreshes after its own
  writes.
- The header shows a **Demo** badge, **Start over** (confirm → `end_demo` →
  a fresh demo) and **Get started** (leaves the demo for `/login?signup=1`;
  inside the marketing site's frame it opens in the whole window).
- Controls the backend refuses explain themselves with a `TapHint`
  (`useDemoTapHint`): linking a bank, adding or removing members. PIN, passkey
  and join-a-household settings are hidden.
- If the demo can't start (busy, throttled, offline) the page says why with
  **Try again**.

## On the marketing site

"Try the demo" links on the landing page (header, hero, closing section) and
the hero phone (`site/src/components/DemoPhone.astro`, `site/public/demo.js`):

- **Wide screens:** a click swaps the hero screenshot for the app's `/demo` in
  a frame. It loads only on click, because every load starts a demo household.
- **Phones and small windows:** the links open `/demo` in a new tab.
- The app allows framing by the apex only (`frame-ancestors
  https://bucketmymoney.com` in `vercel.json`); the site allows framing the app
  (`frame-src` in `site/vercel.json` and `site/public/_headers`).
- Inside the frame, the demo flag uses its own sessionStorage key. The frame
  shares sessionStorage with later top-level visits to the app in the same tab
  (same site), so "Get started" after trying the demo opens a real sign-up.
- Demo links are `nofollow` and the app's `robots.txt` disallows `/demo`, so
  crawlers don't start demos.

## The seed

Mirrors the marketing screenshots (`scripts/seed/pwaScreenshots.ts`,
`pwaPlan.ts`, `pwaFeatureShots.ts`): Jordan (admin, the visitor), Alex, and
two kids; Checking and a Visa; seven grouped buckets with two weeks of
History; Auto-bucket rules; and a complete Plan linked to the Payday rule.

It opens mid pay period with a $3,020 paycheck sitting in Unbucketed, so the
first thing a visitor can do is tap **Run now** on Payday and watch every
bucket fill from the Plan.
Scheduled Auto-bucket runs skip a demo on the day it was created (migration
125, mirrored in the "Next run" label), so a demo started on a Monday or on the
1st or 15th still opens untouched.

**Keeping it working:** the seed calls real RPCs, so a schema or RPC change
that breaks it fails `tests/db/demo.test.ts` in CI (which also checks the
ledger identity and the Payday run). Update the seed with the change.

## Abuse and cost guards

Anonymous sign-in hands anyone a signed-in session, so every path is bounded:

| Guard | Where |
| --- | --- |
| Anonymous users never bootstrap a real household | `handle_new_user()` skips `is_anonymous`; `bootstrap_oauth_household()` requires Google/Apple |
| Only anonymous users can start a demo; real accounts are refused | `start_demo()` |
| A demo's admin can't insert members or accounts, or rewrite an account beyond its owner (no pointing a member at someone else's login, no attaching to another household's bank link) | table grants, migration 126 |
| 6 new demos per IP per hour | `rate_limit_rules` `start_demo` |
| At most 100 live demos (then "busy") | `start_demo()`, advisory-locked |
| Demo row caps: 300 transactions, 300 Auto-bucket runs, 50 buckets, 10 accounts, 10 rules, 10 members, 100 Plan lines, 50 Bitcoin entries | `_enforce_demo_row_limit()` |
| No Edge Function serves an anonymous caller (banks, PINs, passkeys, members) | `supabase/functions/_shared/demo.ts`, used by the shared caller checks and the Teller functions |
| Demos expire after 2 days; Reset frees a slot at once | `cleanup_demo_households()`, `end_demo()` |

Worst case is 100 full demos: a few hundred thousand small rows (tens of MB).
A typical demo is about 60 rows. Supabase also limits anonymous sign-ins per
IP: 10 an hour on the hosted project (Authentication → Rate Limits; local dev
uses `[auth.rate_limit] anonymous_users`). Each anonymous sign-in counts as a
monthly active user (50,000 on the free plan), so this limit, not the database,
is what bounds the cost of a scripted attack. If abuse shows up, the next lever is
CAPTCHA on sign-in (Cloudflare Turnstile is free).

## Hosted setup

Anonymous sign-in is an Auth setting, not a migration: turn it on in the
Supabase dashboard (Authentication → Sign In / Providers → Allow anonymous
sign-ins) before the demo UI ships, or `/demo` shows "Couldn't start the demo." Local dev has it on in `supabase/config.toml`.
