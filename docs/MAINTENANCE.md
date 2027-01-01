# Maintenance and operations

Operator notes, security checklists, and asset-regeneration commands. **Not**
required reading for understanding the product — see [CONTEXT.md](../CONTEXT.md)
and [README.md](../README.md). Intended for contributors and AI agents working
in the repo.

## Local development commands

| Command | Purpose |
| ------- | ------- |
| `npm run db:start` | Local Postgres + Auth + Studio (54323); signup emails in Inbucket (54324) |
| `npm run dev:phone` | Vite on LAN for phone UI testing (same WiFi) |
| `npm run functions:serve` | Edge Functions (second terminal; needs `supabase/functions/.env`) |
| `npm run db:stop` | Stop local stack |
| `npm run db:reset` | Re-apply all migrations (empty data) |
| `npm run db:seed` | List local seed scenarios (or seed one; see below) |
| `npm run db:reset:seed -- <scenario>` | Reset DB, then seed a scenario |
| `npm run db:types` | Regenerate `src/types/database.ts` from local DB |
| `source scripts/env-local.sh` | Load local API URL + keys into your shell |
| `node scripts/supabase-env.mjs` | Print `export …` lines (for manual copy) |
| `npm run test:db` | RLS + `move_money` + transaction visibility (local Supabase) |
| `npm run test:e2e` | Playwright smoke (Docker + local Supabase; first run: `npx playwright install chromium`) |
| `npm run pwa:screenshots` | Refresh PWA manifest install PNGs (local seed + Playwright; not CI) |
| `npm run pwa:gifs` | Refresh README demo GIF (`pwa-gifs` seed + Playwright; not CI) |
| `npm run test:all` | Unit + database tests |
| `npm run check:full` | Lint + all tests + production build |

Point `.env.local` at local Supabase (`source scripts/env-local.sh` once per
shell, or paste keys from `npm run db:status`). Edge Function secrets stay in
`supabase/functions/.env`.

**Fast loop:** leave `supabase start` running in one terminal; use another for
`npm run dev` (or `npm run dev:phone`). After pulling SQL changes: `npm run db:reset`.

**Phone on same WiFi:** `npm run dev:phone` — binds Vite to your LAN and points
`VITE_SUPABASE_URL` at `http://<lan-ip>:54321` for that session only.

### Local database scenarios

After `npm run db:start`, seed demo data with fixed credentials (local Docker only):

```bash
npm run db:seed                    # list scenarios
npm run db:reset:seed -- all       # wipe + seed every scenario (recommended)
npm run db:reset:seed -- household # wipe + seed one scenario only
npm run db:seed -- pin-household   # seed into current DB (run after reset)
```

Each scenario is its own family. Admin email is **`<scenario>@bmm.dev`**. Password
is always **`asdfasdf`**. After `all`, sign out and sign in with another email to
switch — no reset needed.

| Scenario | Admin email | What you get |
| -------- | ----------- | ------------ |
| `all` | (every row below) | All families at once — credential table printed at end |
| `solo` | `solo@bmm.dev` | Empty app, good for first-run UX |
| `household` | `household@bmm.dev` | Admin + shared member + kid, $1k cash, buckets, send |
| `rebalance` | `rebalance@bmm.dev` | $200 cash, $450 allocated (negative Unbucketed) |
| `pin-household` | `pin-household@bmm.dev` | Like `household`, PIN **0000** on Alex and Sam |
| `linked-kid` | `linked-kid@bmm.dev` | Kid with assigned manual account — Send blocked |
| `admin-no-pin` | `admin-no-pin@bmm.dev` | Admin only, no PIN — PIN setup in Settings |
| `kid-view` | `kid-view@bmm.dev` | Admin + kid (PIN **0000**), no shared member |
| `many-buckets` | `many-buckets@bmm.dev` | 15 pool buckets — scroll and reorder |
| `history` | `history@bmm.dev` | ~40 moves and sends — History volume |
| `shared-only` | `shared-only@bmm.dev` | Shared member (PIN **0000**), no kid |
| `golden` | `golden@bmm.dev` | R + S + 5 kids (PIN **0000**), 6 linked bank accounts ($25k each; K and A assigned), 30 emoji buckets ($100 each), J/T/Z with $10k each |
| `pwa-screenshots` | `pwa-screenshots@bmm.dev` | Emoji buckets, green Unbucketed — PWA install screenshot source |
| `pwa-gifs` | `pwa-gifs@bmm.dev` | $5k Unbucketed, no buckets — README demo GIF source |

CI does **not** run seeds — database tests create their own fixtures.

## Regenerating README / PWA assets

**When to refresh:** After any **significant UI/UX change** to Buckets, Plan,
History, Kids, Admin, or the app shell — update **both** the install screenshots and the
README demo GIF in the same PR (or immediately after) so GitHub, the PWA install
sheet, and README readers stay in sync with the product.

| Asset | Where it appears | Command |
| ----- | ---------------- | ------- |
| Install PNGs | PWA manifest (`public/screenshots/`), [README Screenshots](./README.md#screenshots) | `npm run pwa:screenshots` |
| Demo GIF | [README Demo](./README.md#demo) | `npm run pwa:gifs` |
| Feature crops | Marketing site feature cards (`public/features/`, copied into `site/`) | `npm run pwa:screenshots` (same run) |

Cosmetic copy tweaks usually do not need a refresh; new layouts, tabs, flows, or
visual hierarchy do.

**Demo GIF** ([`public/demos/organize-money.gif`](../public/demos/organize-money.gif)):

```bash
npm run pwa:gifs
```

Resets the `pwa-gifs` seed, captures with Playwright + ffmpeg (`brew install ffmpeg`
first on a Mac that doesn't have it). Constants in
[`scripts/seed/pwaDemoGifs.ts`](../scripts/seed/pwaDemoGifs.ts).

**Install screenshots** (`public/screenshots/*.png`, manifest `screenshots`):

```bash
npm run db:reset:seed -- pwa-screenshots
npm run pwa:screenshots
```

The same run also writes the marketing site's feature crops
(`public/features/feature-*.png`, 2x) via
[`tests/pwa-screenshots/featureShots.ts`](../tests/pwa-screenshots/featureShots.ts),
seeding two demo Auto-bucket rules first
([`scripts/seed/pwaFeatureShots.ts`](../scripts/seed/pwaFeatureShots.ts)). The crop
rectangles are hard-coded CSS pixels on the demo layout; adjust them if Buckets,
Auto-bucket, or History layout shifts. Regenerating also re-saves `history.png`, so
only commit PNGs that changed on purpose.

The run also saves `public/screenshots/plan.png` (the Plan tab, in the manifest and
on the marketing site): it seeds a zero-based demo plan that balances to $0.00 and
links the Payday rule ([`scripts/seed/pwaPlan.ts`](../scripts/seed/pwaPlan.ts)), and
sets that member's View to Compact with Every 2 weeks, Twice a month and Monthly.
And `public/screenshots/household-picker.png` (the `/login/family`
picker on a fresh device; marketing site only, not in the manifest). Captured at **412×915**. Bucket names and manifest entries in
[`scripts/seed/pwaScreenshots.ts`](../scripts/seed/pwaScreenshots.ts).

## App icon and logo

The masters live in [`assets/brand/`](../assets/brand/) (1024px):

| Master | Used for |
| ------ | -------- |
| `app-icon-1024.png` | Square app icons, Apple touch icon (the OS rounds the corners) |
| `app-icon-maskable-1024.png` | Android maskable icons: the art at 80% with the background carried to the edges |
| `bucket-mark.png` | The bucket on transparency: favicons, `favicon.ico`, the Buckets tab, the logo on our own pages |

`node scripts/generate-icons.mjs` (after `npm install --no-save sharp`) writes every
size into `public/` and `site/public/favicon.ico`, plus `icons/logo-192.png`, the
bucket alone filling its square, for the logo on our own pages (header, sign-in,
loading, offline page, marketing site). Those pages are already dark, so the logo
never sits on the icon's dark square. The app's header logo also appears in
`site/public/og.png` (1200×630), which has no generator: patch the 27px logo at
(787, 77) by hand if the logo changes, then refresh the screenshots and demo GIF (above).

## Marketing site

`site/` is the public landing page — a static [Astro](https://astro.build)
site with Tailwind v4, separate from the app (its own `package.json`, no
React; two small same-origin scripts, `contact.js` and `demo.js`). It reuses
the app's screenshots, demo GIF and icons:
`site/scripts/copy-app-assets.mjs` copies them from the repo-root `public/`
at dev/build time (gitignored), so refreshing them with `npm run
pwa:screenshots` / `npm run pwa:gifs` updates the site too.

```bash
npm --prefix site install   # once
npm run site:dev            # http://localhost:4321, live reload
npm run site:build          # static output in site/dist
```

- **Copy** lives in `site/src/pages/index.astro`, drawn from
  [BRAND.md § Product narrative](./BRAND.md#product-narrative). The app's
  no-subtitles rule is for app UI; marketing pages explain, but keep the same
  voice and only claim what the app actually does.
- **App links** come from `PUBLIC_APP_URL` (default
  `https://app.bucketmymoney.com`) in `site/src/lib/links.ts`.
- **Live demo:** the hero phone loads the app's `/demo` in a frame on click
  ([DEMO.md § On the marketing site](./DEMO.md#on-the-marketing-site)). To try
  it locally, run the app on a port and the site with `PUBLIC_APP_URL` pointing
  at it.
- **Old app URLs:** `site/public/_redirects` sends `/login`, `/join`, etc. on the apex
  to the app; `site/public/sw.js` retires the old installed app's service worker.
- **Pages & SEO:** `privacy` and `terms` share `site/src/layouts/Legal.astro`; `404.astro`
  is served via `not_found_handling: "404-page"`. `site/public/sitemap.xml` is hand-kept —
  add a `<url>` when you add a page. Search Console is verified by a DNS TXT record on
  `bucketmymoney.com` in Cloudflare.
- **CI:** the **marketing site build** job builds it on every PR; `site/`-only
  diffs skip the db and e2e jobs.
- **Hosting (planned):** Cloudflare Workers static assets (free, fine for commercial
  use; Vercel Hobby is non-commercial). Config in `site/wrangler.jsonc`. In the
  Cloudflare dashboard (Workers & Pages → Create → Import a repository): project
  name `bucketmymoney-site`, Path (root directory) `site`, build command
  `npm run build`, deploy command `npx wrangler deploy`, variable `NODE_VERSION=22`.
  Headers ship in `site/public/_headers` (mirror of `site/vercel.json`; keep both in sync).
  Domains: site on `bucketmymoney.com` (Cloudflare), app on `app.bucketmymoney.com`
  (Vercel).

## Tailwind CSS v4

This project uses Tailwind **v4** (CSS-first). Configuration lives in
`src/index.css` via `@import "tailwindcss";` and optional `@theme { … }` blocks —
**not** `tailwind.config.{js,ts}`, v3 `@tailwind` directives, or PostCSS config.
The Vite plugin is `@tailwindcss/vite` in `vite.config.ts`.

## CI and hosted deploy

Every push to `main` and every PR runs
[`.github/workflows/ci.yml`](../.github/workflows/ci.yml): lint + unit + build
(always); database RLS tests and Playwright e2e when the diff can affect app or
Postgres ([`scripts/ciChangedScope.mjs`](../scripts/ciChangedScope.mjs)).

After green CI on `main`, [`.github/workflows/deploy-supabase.yml`](../.github/workflows/deploy-supabase.yml)
applies migrations and deploys Edge Functions. PRs do not touch production.

Full workflow, Vercel gating, and troubleshooting: [CONTRIBUTING.md](../CONTRIBUTING.md).

### Fast deploy (temporary switch)

Normally a merge deploys only after the **whole** CI run on `main` finishes. That
run repeats the database and e2e tests the PR already passed and can take
6–17 minutes, while the deploy itself takes under one. For a single-user app
during active work you can deploy on merge instead, with one repository Actions
variable:

| Action | Command |
| ------ | ------- |
| Turn **on** | `gh variable set FAST_DEPLOY --body true` |
| Turn **off** (default) | `gh variable delete FAST_DEPLOY` |
| Check | `gh variable list` |

While it is `true`: a push to `main` runs **Deploy Supabase** immediately (event
`push`) and the CI-gated trigger (`workflow_run`) steps aside, so there is no
double deploy. CI still runs in parallel, and PR CI must still pass before the
merge. Every fast run prints a `FAST_DEPLOY is ON` warning annotation. Manual
runs (`workflow_dispatch`) are unchanged and still require a green CI run for
the commit.

**Risk:** a bad merge reaches production *before* its main-CI result. That is
acceptable for one user mid-task, not for a real multi-household app. **Turn it
off when the task is done, and always before other households use the app.**
Unset = the safe, gated behavior; the switch is `vars.FAST_DEPLOY` in the job
`if:` of [`deploy-supabase.yml`](../.github/workflows/deploy-supabase.yml).
Agents: never flip it on your own; the owner decides.

### Verifying the pre-auth rate limit (hosted)

Join-code lookups, PIN login, and passkey endpoints are limited per client
address (`pre_auth_rate_limit` / `check_pre_auth_rate_limit`, keyed on an
address the caller cannot choose: `cf-connecting-ip`, then `sb-forwarded-for`,
then the **last** `x-forwarded-for` entry; IPv6 by /64; see migration 107 and
`supabase/functions/_shared/clientIp.ts`). After touching that code, or if the
hosting setup changes, prove it still holds with
[`scripts/check-xff-rate-limit.mjs`](../scripts/check-xff-rate-limit.mjs)
(read-only lookups of random invalid codes; it finds the public Supabase URL and
key in the site's own bundle):

| Command | Expected |
| ------- | -------- |
| `node scripts/check-xff-rate-limit.mjs` | ~20 answered, then refused (a faked `X-Forwarded-For` is ignored) |
| `node scripts/check-xff-rate-limit.mjs --edge` | same, for the Edge Function path |
| `node scripts/check-xff-rate-limit.mjs --two-network --edge` | **PASS**: guided; uses up this network's budget, tells you to switch networks (phone hotspot, phone Wi-Fi off), and checks the second address still gets its own full budget |

Each run blocks your own address from that endpoint for about a minute, so wait
a minute between runs. Last verified against production on 2026-10-23.

### Production Supabase deploy (one-time secrets)

Create a GitHub **environment** named `production` and add:

| Secret | Where to get it |
| ------ | ---------------- |
| `SUPABASE_ACCESS_TOKEN` | [Supabase account tokens](https://supabase.com/dashboard/account/tokens) (CI/CD scope) |
| `SUPABASE_PROJECT_REF` | Project Settings → General → Reference ID |

If **Deploy Supabase** fails, the hosted DB or functions may lag the Vercel
frontend. The workflow opens (or comments on) a `Deploy Supabase failed on main`
GitHub issue with the run link, so a failure is visible without checking Actions.

Manual fallback:

```bash
npx supabase link
npx supabase db push
npx supabase functions deploy
npx supabase unlink
```

### Scheduled balance refresh (production)

Migration `84` schedules a pg_cron sweep (`scheduled-balance-refresh`, every
10 min; renamed from migration 81's `teller-scheduled-balance-refresh`) that
pings the `simplefin-scheduled-refresh` Edge Function to re-pull any linked
balance older than the cadence. It stays **inert** until you wire the shared
secret — safe to deploy first, activate later. Provider background in
[BANK_PROVIDERS.md](./BANK_PROVIDERS.md).

1. Pick a strong random secret (e.g. `openssl rand -hex 32`).
2. Give the Edge Function the secret:

   ```bash
   npx supabase secrets set SCHEDULED_REFRESH_SECRET=<secret>
   # optional tuning (defaults 6h / 25):
   # npx supabase secrets set SCHEDULED_REFRESH_CADENCE_HOURS=6 SCHEDULED_REFRESH_BATCH=25
   ```

3. Give pg_cron the same secret + the function URL via Supabase Vault (SQL editor):

   ```sql
   select vault.create_secret(
     'https://<project-ref>.supabase.co/functions/v1/simplefin-scheduled-refresh',
     'simplefin_scheduled_refresh_url');
   select vault.create_secret('<secret>', 'scheduled_refresh_secret');
   ```

   (An existing `scheduled_refresh_secret` from the Teller era carries over —
   only the URL secret is new. The old `scheduled_refresh_url` entry is
   unused and can be deleted.)

To add the Plaid sweep (flag-gated households only), also set:

   ```bash
   npx supabase secrets set PLAID_CLIENT_ID=<id> PLAID_SECRET=<secret> PLAID_ENV=production
   ```

   ```sql
   select vault.create_secret(
     'https://<project-ref>.supabase.co/functions/v1/plaid-scheduled-refresh',
     'plaid_scheduled_refresh_url');
   ```

   For push-fresh balances (Plaid webhooks), also set the receiver URL —
   webhooks stay off until this exists; existing Items self-configure on
   their next sweep tick:

   ```bash
   npx supabase secrets set PLAID_WEBHOOK_URL=https://<project-ref>.supabase.co/functions/v1/plaid-webhook
   ```

Verify: `select * from cron.job where jobname = 'scheduled-balance-refresh';`
and, after a tick, check recent `net._http_response` rows / the function's
Invocations. Rotating the secret = update both the Edge Function secret and the
`scheduled_refresh_secret` Vault entry.

## Auth email (custom SMTP)

Supabase Auth sends sign-up confirmations and password resets through
**Resend** (free plan: 3,000 emails a month, 100 a day) as
`Bucket My Money <noreply@bucketmymoney.com>`. Set up on 2026-12-07:

- **Supabase** → Authentication → Emails → SMTP Settings: host `smtp.resend.com`,
  port 465, username `resend`, password = a Resend API key with *Sending access*
  limited to `bucketmymoney.com`. Custom SMTP raises the Auth email rate limit
  from 2 to 30 an hour (Authentication → Rate Limits).
- **Cloudflare DNS** (added by hand, so Resend has no access to the zone):
  `resend._domainkey` TXT (DKIM), `send` and `rsend` CNAMEs to Resend
  (DNS only, not proxied), and `_dmarc` TXT `v=DMARC1; p=none;`. They sit
  alongside the apex Email Routing MX/SPF records and don't change them.
- Click and open tracking are off. Delivery logs: Resend → Logs.
- **Templates** (Authentication → Emails → Templates) are pasted from
  `supabase/templates/` (`confirmation.html` → Confirm sign up,
  `recovery.html` → Reset password; local Supabase loads the same files).
  Their links go to the app (`{{ .SiteURL }}/…?token_hash=…&type=…`), which
  verifies the token itself (`src/lib/emailLink.ts`), so no email links to the
  `supabase.co` project domain. Change a template only after the app that reads
  its link is live.
- Rotating the key: create a new Resend key, paste it into the SMTP password,
  save, then delete the old key.

## Before inviting more households

- **Edge Function secrets.** Keep a copy of Edge Function secrets (Plaid keys,
  signing secrets) in a password manager; database backups do not contain them.

### Database backups

`db-backup.yml` runs nightly (09:17 UTC, or **Actions → Database backup → Run
workflow**): `pg_dump` of `public`, `auth` and `supabase_migrations` through the
Supabase session pooler, encrypted with GPG (AES-256), uploaded to the private
Cloudflare R2 bucket `bmm-db-backups`, then restored into a throwaway Postgres
and checked against the source's table list. The bucket's lifecycle rule deletes
objects after 30 days.

Secrets (repo Actions): `BACKUP_DATABASE_URL` (session-pooler URI),
`BACKUP_ENCRYPTION_KEY` (also in the password manager; without it a backup
cannot be read), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (token scoped to the
one bucket).

Cost guards: free tier is 10 GB storage and 1M writes a month; a nightly dump is
a few MB. The job fails if the encrypted dump is under 20 kB or over 200 MB, or
the bucket exceeds 2 GB. Any failure opens (or comments on) a `Nightly database
backup failed` issue (test it with **Run workflow → test_alert**, then close the issue). Cloudflare has no hard spending cap; a billing budget
alert emails at $1.

Restore (disaster recovery) — decrypt, then restore into a **new** Supabase
project or local Postgres, never over production:

```bash
aws s3 cp s3://bmm-db-backups/db/<year>/<month>/<file>.dump.gpg . \
  --endpoint-url https://a41f52c50c64b9c10dc10c86544fa176.r2.cloudflarestorage.com
gpg --decrypt --output backup.dump <file>.dump.gpg   # prompts for the encryption key
pg_restore --no-owner --clean --if-exists -d "<target connection string>" backup.dump
```

`scripts/backup/verify-restore.sh <file>` does the same into a Docker scratch
database; run it by hand to test a downloaded backup.

### Error reports

The app reports its own crashes so they can be fixed. `src/lib/errorReports.ts`
catches uncaught errors, unhandled promise rejections and render errors (from
`ErrorBoundary`) in **production builds only**, skips noise (dropped
connections, aborts, stale chunks, browser extensions), sends at most 10 a
session, and posts them off the main path to the `report_client_error` RPC
(migration 121) as **anon with no session**, so nothing ties a report to a
person or household.

The RPC scrubs before storing, whatever the client sends, and fails safe (when
in doubt, text goes): numbers, emails, ids, long tokens, all-capital codes, URL
user names, `=(…)` values, and everything from a quote to the end of its line
(contractions like `it's` and single-word code identifiers like `'id'` are
kept, so a stray quote can never leave quoted text behind). Stack frames keep
their file name and final `line:col`; React keeps its `error #418` codes.
Routes are stored only if they are one of the app's routes (else `other`;
**add a new route to the list in `report_client_error`**), versions only if
they look like `1.2.3`. It stores the day, not the time, and no row id; one row
per error per day with a count; at most 200 rows a day; 30 an hour and 40 a day
per address (pre-auth limiter endpoints `client_error`, `client_error_day`);
kept 30 days (`client-errors-cleanup` cron). Only the service role can read
`client_errors`; nothing a reporter sends is ever published.

**Reading them:** Supabase dashboard → Table Editor → `client_errors` (sort by
`day`, then `count`). An error's identity (`fingerprint`) is its message and
the code chunk of its first stack frame (base name, no build hash), so it holds
across deploys.

**Daily nudge:** `error-report.yml` (14:07 UTC, or **Actions → Error report →
Run workflow**) counts yesterday's (UTC) reports with `BACKUP_DATABASE_URL` in
a read-only transaction (`scripts/error-report/query.sql`) and comments the
numbers on the open `Error report` issue it opened, or opens one; GitHub emails
the owner. Numbers only, because the repo is public and anyone can send a
report. Quiet days post nothing. Close the issue whenever; the next report
opens a fresh one.

Stacks are minified. To read one, check out that version's merge commit
(`git log --oneline --grep '^v<version>:'`), run `npx vite build --sourcemap`,
and look up the line and column in the matching chunk's map.

### Sign-up summary

A daily heads-up about new sign-ups, so a wave of bot accounts shows up the
next morning instead of at the end of the month. `signup-report.yml` (14:23 UTC,
or **Actions → Sign-up summary → Run workflow**) counts yesterday's (UTC)
sign-ups with `BACKUP_DATABASE_URL` in a read-only transaction
(`scripts/signup-report/query.sql`) and comments one line on the open
`Sign-ups` issue it opened, or opens one; GitHub emails the owner:

- **New households:** real (non-demo) households created that day, split by how
  the account owner signed up (email, Google, Apple), and how many email ones
  haven't confirmed the address yet.
- **Members added:** logins added to real households that day (PIN kids, other
  adults), account owners left out.
- **Demos open now:** a live count, not a daily one, because ending a demo
  deletes it. `start_demo()` caps it at 100.

Numbers only, because the repo is public: who signed up stays in the Supabase
dashboard (Authentication → Users, sort by Created). Quiet days post nothing,
unless 50 or more demos are open. Close the issue whenever; the next sign-up
opens a fresh one.

## Security and production checklist

### Production deploy automation

- [x] **CI/CD:** after green CI on `main`, `deploy-supabase.yml` runs `db push` + `functions deploy`
- [x] Notification when **Deploy Supabase** fails on `main` — the workflow opens
      (or comments on) a `Deploy Supabase failed on main` GitHub issue

**Auto-bucket backend:** migrations `48`–`61` enable **pg_cron** on hosted Supabase.
See [AUTO_ORGANIZE.md § Scheduler](./AUTO_ORGANIZE.md#scheduler-cost--scale).

### Before connecting real bank data

These items are **SECURITY-CRITICAL** before other families or a public paid launch.

- [x] Real RLS policies — `00000000000001_rls_and_auth_bootstrap.sql`
- [x] Multi-family RLS audit — `tests/db/rls.test.ts`, `move_money.test.ts`, `transactions.test.ts`
- [x] `auth_family_id()` with `SECURITY DEFINER` + empty `search_path`
- [x] Teller webhook signature verification in `supabase/functions/teller-webhook/`
- [x] SimpleFIN Access URLs locked to the service role — `simplefin_connections` has RLS on, zero policies (`tests/db/simplefin.test.ts`)
- [ ] ~~Rotate the Teller application certificate + private key~~ — moot while Teller is quiesced ([BANK_PROVIDERS.md](./BANK_PROVIDERS.md)); revisit only if a Teller v2 ships.

To turn PEM files into single-line `\n`-escaped env values:

```bash
awk 'BEGIN{ORS="\\n"} {print}' /path/to/certificate.pem
awk 'BEGIN{ORS="\\n"} {print}' /path/to/private_key.pem
```

### Publishable and secret API keys (hosted)

Supabase is migrating from legacy JWT `anon` / `service_role` to publishable/secret keys.
The app prefers `VITE_SUPABASE_PUBLISHABLE_KEY` when set. See
[Supabase migration guide](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys).

### Production database

One-time, before the first non-builder family signs up:

- [ ] **Enable PITR** (Supabase → Database) once real data would hurt to lose

Standing rules (never "done"):

- **Keep prod unlinked on dev machines** — routine work is local Docker only
- **Bulk data changes:** local Docker only; hosted changes via dashboard SQL Editor yourself

See `.cursor/rules/production-database.mdc` and [CONTEXT.md § Production database](../CONTEXT.md).

### Teller environments

Set both `VITE_TELLER_ENVIRONMENT` (`.env.local`) and `TELLER_ENVIRONMENT`
(`supabase/functions/.env`) to match: `sandbox` | `development` | `production`.

#### Sandbox test credentials

In `sandbox` mode, password is always `password`:

| Username | Behavior |
| -------- | -------- |
| `username` | Happy path — immediate successful enrollment |
| `otp` | OTP MFA — code `0000` |
| `challenge` | Knowledge-based MFA — answer `blue` |
| `disconnected` | Enrolls, then disconnects on first API call |
| `account_locked`, `credentials_invalid`, etc. | `enrollment.disconnected.*` reasons as username |
| `verify.microdeposit` | Microdeposit verification flow |

Full matrix: <https://teller.io/docs/guides/sandbox>

## Deferred and follow-ups

- Operator ledger monitoring (`check-invariant`) — deferred until possible paid SaaS; see CONTEXT.md § Data Integrity
