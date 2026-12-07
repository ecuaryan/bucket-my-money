<p align="center">
  <a href="https://bucketmymoney.com">
    <img src="public/icons/icon-384.png" alt="Bucket My Money" width="128" height="128" />
  </a>
</p>

# Bucket My Money

**Live:** [bucketmymoney.com](https://bucketmymoney.com) · App: [app.bucketmymoney.com](https://app.bucketmymoney.com) · **[Try the live demo](https://app.bucketmymoney.com/demo)** (no account)

Bucket My Money is a progressive web app for organizing cash into **buckets**
— so you know what's actually available, not just what your bank shows. Use it
solo or with a shared household: connect read-only bank accounts and credit
cards, set money aside from **Unbucketed**, and see where your money is at a
glance. Credit cards count against the number — what you see is cash minus card
debt, so a swipe can't hide from your budget. When the balance moves, pick
which bucket covers it. A zero-based **Plan** lays out the household's pay down
to the last dollar and can fill the buckets on payday.

## Engineering highlights

A deployed, production-grade app, built to be correct with money and safe with
other people's data.

- **A money invariant enforced in the database.** Cash minus card debt always equals
  bucket allocations plus the Unbucketed pool. It is derived in Postgres, and balances
  change only through `SECURITY DEFINER` RPCs (`move_money`, `give_money`) — clients
  cannot write them. Database tests pin the behavior.
- **Multi-tenant isolation at the row level.** Every table carries a `family_id` and
  RLS policies scope every query. A kid's login can't read family balances or other
  members' data — enforced in the policies, not the UI, and tested against a real
  local Postgres (45 database test files).
- **Layered authentication.** Email and Google sign-in (Apple supported, off by default), 4-digit PIN with atomic
  attempt counting and lockout, and WebAuthn passkeys (Face ID / Touch ID) with a PIN
  step-up. Pre-auth rate limiting lives in Postgres so it holds across Edge Function
  instances.
- **Server-side secrets and bank data.** Bank credentials sit in service-role-only
  tables behind 36 Deno Edge Functions; none of it reaches client code. Provider
  access goes through a swappable layer (SimpleFIN, Plaid, Teller).
- **Security reviewed, then fixed.** I ran a structured security audit of the code.
  It found a real flaw (a child could insert a bucket with a negative balance through
  the API); I reproduced it locally, fixed it, and added regression tests. Related
  hardening: deploy-pipeline gating, PIN-reset session revocation, unlock rate limits,
  and exact WebAuthn origins.
- **Exact money math in two languages.** The Plan converts every line between
  weekly, every-two-weeks, twice-a-month, monthly and yearly with integers only
  (BigInt cents, basis points, true floor division), in TypeScript and in identical
  SQL, pinned by one set of shared test vectors. A linked Auto-bucket rule is kept
  equal to the plan by statement triggers behind a guard only the sync can pass.
- **Tested and shipped like a team project.** About 1,100 unit tests, 370+ database
  tests and Playwright end-to-end smoke tests run in CI. Merges to `main` deploy
  automatically after CI passes: Vercel for the app, Cloudflare for the marketing
  site, and GitHub Actions applying Supabase migrations (125+) and Edge Functions.
- **A live demo on the real backend.** Each visitor gets a private, pre-filled
  household through anonymous sign-in, built by the app's own RPCs, so the demo can't
  drift from the product. Per-network throttles, a live-demo cap, per-demo row limits
  and hourly cleanup keep it inside the free tier ([docs/DEMO.md](./docs/DEMO.md)).
- **Backed up and cost-capped.** A nightly GitHub Action takes a client-side-encrypted
  database dump to a private Cloudflare R2 bucket (30-day retention), restores it into
  a scratch Postgres to prove it works, and opens an issue on any failure. Size caps
  and a billing alert keep it inside the free tier.
- **Considered product detail.** Installable offline-capable PWA, a hide-amounts
  mode with hold-to-peek, drag-to-reorder buckets, groups and plan lines, a plan two
  people edit live on their own phones, and a written voice and copy guide
  ([docs/BRAND.md](./docs/BRAND.md)).

## How it's built

One developer working with AI coding agents (Claude Code and Cursor). The repo is
set up so an agent works to the same standard every time:

- **Rules the agents load.** [AGENTS.md](./AGENTS.md) (imported by `CLAUDE.md`) and
  `.cursor/rules/` hold the conventions: money moves only through RPCs, tenant
  isolation lives in RLS, Tailwind v4 patterns only, no helper text in the UI.
- **A written voice.** [docs/BRAND.md](./docs/BRAND.md) fixes the vocabulary
  (Unbucketed, Auto-bucket, household) and the copy rules, so UI text stays
  consistent from one change to the next.
- **One versioned PR at a time.** Every change is a PR titled with its version
  (`vX.Y.Z: …`) that merges only on green CI, and merging is what deploys
  ([CONTRIBUTING.md](./CONTRIBUTING.md)). No PR opens without my go-ahead.

## Demo

**[Try the live demo](https://app.bucketmymoney.com/demo)**: your own sample household,
no account, gone after two days. Tap any bucket to move money between it and
**Unbucketed**, or tap **Run now** on Payday (Auto-bucket tab) to fill them all at once.

Your bank shows one balance. Buckets show where that money actually is —
create a few, set money aside from **Unbucketed**, and put them in the order that
fits your life.

<p align="center">
  <img
    src="public/demos/organize-money.gif"
    alt="Buckets tab — create emoji buckets, set money aside from Unbucketed, drag Rent up"
    width="280"
  />
</p>

## Screenshots

Installable progressive web app with phone-sized UI — Buckets, Plan, History, and Kids.
Regenerate after significant UI changes ([docs/MAINTENANCE.md § PWA assets](./docs/MAINTENANCE.md#regenerating-readme--pwa-assets)).

<p align="center">
  <img src="public/screenshots/buckets.png" alt="Buckets tab — Unbucketed and emoji buckets in Home and Fun groups" width="49%" />
  <img src="public/screenshots/plan.png" alt="Plan tab — two paychecks planned down to $0.00 Unplanned, linked to the Payday rule" width="49%" />
</p>
<p align="center">
  <img src="public/screenshots/buckets-rebalance.png" alt="Buckets tab — negative Unbucketed rebalance signal" width="49%" />
  <img src="public/screenshots/history.png" alt="History tab — bucket moves and gives" width="49%" />
</p>
<p align="center">
  <img src="public/screenshots/kids.png" alt="Kids tab — kid balances with Give" width="49%" />
  <img src="public/screenshots/household-picker.png" alt="Who's signing in? — a tile for each household member" width="49%" />
</p>

## What it does

- **Unbucketed + buckets** — cash not yet in a bucket lives in **Unbucketed**; buckets
  are money you've set aside. Credit card balances count against Unbucketed, so the
  number is what you really have. The invariant is enforced and derived in Postgres
  (`move_money`, `give_money`, `member_float`).
- **Household roles** — admin, shared member, and kid views with RLS tenant isolation.
  Sign in with email or Google, with Apple ready to enable ([docs/OAUTH_SIGN_IN.md](./docs/OAUTH_SIGN_IN.md)),
  a 4-digit PIN on shared devices, or Face ID / Touch ID passkeys.
- **Move and give money** — set aside from Unbucketed, cover spends, give to kids; History
  with pagination and notes. A spend bigger than its bucket takes the bucket below $0,
  shown red until it is refilled (kids' buckets stop at $0).
- **Read-only bank link** — SimpleFIN Bridge (user-controlled, read-only), manual money sources and card balances for onboarding; provider-swappable design ([docs/BANK_PROVIDERS.md](./docs/BANK_PROVIDERS.md)).
- **Bucket groups and hidden amounts** — organize buckets into groups, and hide every
  amount on screen with a hold-to-peek button.
- **Auto-bucket** — scheduled or on-demand rules to set aside into buckets (`pg_cron` on hosted).
- **Plan** — a zero-based household pay plan (income → withheld → bills → buckets,
  until Unplanned is $0.00) in every pay rhythm side by side, with exact integer math,
  live two-phone editing, household notes, and an optional link that sets one
  Auto-bucket rule's amounts ([docs/PLAN.md](./docs/PLAN.md)).
- **PWA** — offline fallback, service worker, install screenshots; session-scoped auth.
- **Marketing site** — a static Astro landing page in `site/` at
  [bucketmymoney.com](https://bucketmymoney.com), with privacy, terms and contact pages.
- **Feature flags** — owner-controlled, per-household flags gate experimental features
  to a single household without shipping them to everyone; read-only in the client, zero
  cost for households without a flag ([docs/FEATURE_FLAGS.md](./docs/FEATURE_FLAGS.md)).
- **Tests** — Vitest unit tests, database RLS/RPC tests, Playwright smoke e2e; CI on every PR.

Product truth and balance model: [CONTEXT.md](./CONTEXT.md).

## Stack

- Vite + React 19 + TypeScript
- Tailwind CSS v4 (CSS-first — see [docs/MAINTENANCE.md](./docs/MAINTENANCE.md))
- `vite-plugin-pwa` (manifest + service worker)
- React Router 7
- Supabase (Auth, Postgres, Realtime, Edge Functions)
- SimpleFIN Bridge (read-only bank connection; Plaid behind a per-household flag; Teller
  quiesced — [docs/BANK_PROVIDERS.md](./docs/BANK_PROVIDERS.md))
- Hosting: the app on Vercel, the marketing site (Astro + Tailwind v4) on Cloudflare,
  migrations and Edge Functions deployed by GitHub Actions after CI passes; nightly
  encrypted database backups to Cloudflare R2

## Architecture

```
src/
  components/{ui,layout}/   reusable primitives + app shell
  features/                 auth, buckets, plan, give, kids, history, accounts, admin, settings, bitcoin
  lib/                      supabase, auth, buckets, accounts
  hooks/                    shared React hooks
  types/                    DB types (supabase gen types)
  sw.ts                     PWA service worker (injectManifest)
public/
  icons/                    PWA icons
  screenshots/              install UI assets
  demos/                    README demo GIF
site/                       static Astro marketing site (own package.json)
supabase/
  migrations/               SQL migrations (sequential numeric prefixes)
  functions/                Deno Edge Functions
```

| Edge Function | Purpose |
| ------------- | ------- |
| `simplefin-claim` | Claim a one-time Setup Token, store the Access URL (service-role only) |
| `simplefin-accounts-confirm` | Import the chosen accounts, classified cash vs card |
| `simplefin-refresh` | On-demand balance re-pull (30-min server throttle) |
| `simplefin-transactions-list` | Recent bank activity window (fetched on demand, not persisted) |
| `simplefin-disconnect` | Remove a connection + its local accounts |
| `simplefin-scheduled-refresh` | pg_cron cadence sweep — keeps balances fresh |
| `plaid-*` | Plaid connector behind the per-household `plaid` flag: link, exchange, refresh, transactions, webhook ([docs/BANK_PROVIDERS.md](./docs/BANK_PROVIDERS.md)) |
| `teller-*` | Quiesced Teller provider, kept for a possible v2 ([docs/BANK_PROVIDERS.md](./docs/BANK_PROVIDERS.md)) |
| `check-invariant` | Ledger check stub (deferred) |

Balances stay current two ways: the **manual refresh** button (on demand, 30-min
throttle) and the **scheduled sweep** (`simplefin-scheduled-refresh`, every 10 min
via pg_cron) which re-pulls any linked balance older than the cadence
(`SCHEDULED_REFRESH_CADENCE_HOURS`, default 6h) — SimpleFIN has no webhooks, and
its ~24 requests/day budget shapes both. One-time production setup in
[docs/MAINTENANCE.md](./docs/MAINTENANCE.md).

Auth/member functions (PIN login, member management, WebAuthn passkeys) are
omitted here — see `supabase/functions/` for the full list.

## Local development

```bash
npm install
cp .env.example .env.local
npm run db:start          # first time: Docker + local Supabase (~1 min)
source scripts/env-local.sh && npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Try demo data: `npm run db:reset:seed -- household`
then sign in as `household@bmm.dev` / `asdfasdf`.

| Command | Purpose |
| ------- | ------- |
| `npm run check:full` | Lint + unit + database tests + production build |
| `npm run test:db` | RLS and money RPC tests (needs `db:start`) |
| `npm run test:e2e` | Playwright smoke (needs `db:start`) |

Full command list, seed scenarios, PWA asset regen, and security checklists:
[docs/MAINTENANCE.md](./docs/MAINTENANCE.md). PR workflow and CI:
[CONTRIBUTING.md](./CONTRIBUTING.md).

## Documentation

| Document | Contents |
| -------- | -------- |
| [CONTEXT.md](./CONTEXT.md) | Product brief, balance model, schema, security |
| [docs/BRAND.md](./docs/BRAND.md) | Voice, Unbucketed terminology, product narrative |
| [docs/AUTO_ORGANIZE.md](./docs/AUTO_ORGANIZE.md) | Auto-bucket feature and cron |
| [docs/PLAN.md](./docs/PLAN.md) | Plan tab: zero-based pay plan, exact math, the Auto-bucket link |
| [docs/CREDIT_CARDS.md](./docs/CREDIT_CARDS.md) | How card balances count against Unbucketed |
| [docs/BITCOIN.md](./docs/BITCOIN.md) | Per-kid Bitcoin purchase tracking (flag-gated) |
| [docs/BANK_PROVIDERS.md](./docs/BANK_PROVIDERS.md) | SimpleFIN, Plaid and Teller provider strategy |
| [docs/OAUTH_SIGN_IN.md](./docs/OAUTH_SIGN_IN.md) | Google / Apple sign-in setup |
| [docs/FEATURE_FLAGS.md](./docs/FEATURE_FLAGS.md) | Owner-controlled per-household feature flags |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Branch/PR workflow, CI, deploy sequence |
| [AGENTS.md](./AGENTS.md) | Entry point for AI coding agents |
| [docs/MAINTENANCE.md](./docs/MAINTENANCE.md) | Dev commands, seeds, database backups and restore, TODOs, Teller/prod ops |

## License

Proprietary — all rights reserved. Not open source. See [LICENSE](./LICENSE).
