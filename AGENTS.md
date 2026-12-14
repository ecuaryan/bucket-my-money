# AGENTS.md

Entry point for AI coding agents (and humans) working in this repo.

## Read before starting

1. **[CONTRIBUTING.md](./CONTRIBUTING.md)** — branch/PR workflow, CI check names,
   Vercel gating, **production deploy sequence** (CI → Deploy Supabase → Vercel
   timing), environments (do not push directly to `main`).
2. **[CONTEXT.md](./CONTEXT.md)** — full product brief: problem, users
   and roles, balance model and invariant, schema, security model, and
   what's intentionally out of scope. This is the source of product
   truth. Update it when product decisions change.
3. **[.cursor/rules/](./.cursor/rules/)** — project-specific code
   conventions that Cursor auto-loads. Currently:
   - `tailwind-v4.mdc` — this project uses Tailwind v4 (CSS-first config,
     no `tailwind.config.ts`). Do not generate v3 patterns.
   - `production-database.mdc` — no destructive hosted SQL; local Docker for data.
4. **[README.md](./README.md)** — overview, demo, stack, local dev quick start.
5. **[docs/MAINTENANCE.md](./docs/MAINTENANCE.md)** — full dev commands, seed
   scenarios, PWA asset regen, security TODOs (Teller + production database).
6. **[docs/AUTO_ORGANIZE.md](./docs/AUTO_ORGANIZE.md)** — **Auto-bucket** feature:
   cadence, `auto_organize_*` schema/RPCs, cron, roles, History.
7. **[docs/BRAND.md](./docs/BRAND.md)** — product voice, Unbucketed terminology,
   and the full **Product narrative** (word-for-word). User-facing strings live in
   `src/lib/brand/<feature>.ts` (core, auth, admin, kids, buckets, autoBucket,
   bank, history, plan, giftBudgets); always import from the `@/lib/brand` barrel.
8. **[docs/BANK_PROVIDERS.md](./docs/BANK_PROVIDERS.md)** — SimpleFIN (active),
   Plaid (`plaid` flag, owner's household, 10 lifetime Items), Teller (quiesced).
   `accounts` is provider-neutral; per-provider credential tables are
   service-role only. Client code goes through `src/lib/bankProviders.ts`;
   "linked" is `source <> 'manual'` / `isLinkedAccount()`.
9. **[docs/FEATURE_FLAGS.md](./docs/FEATURE_FLAGS.md)** — per-household flags,
   read-only in the client (`useFeatureFlag`, registry in
   `src/lib/featureFlags.ts`). Live: `bitcoin`, `plaid`, `gift_budgets`.

10. **[docs/OAUTH_SIGN_IN.md](./docs/OAUTH_SIGN_IN.md)** — Google / Apple sign-in:
    dashboard setup, household bootstrap RPC, how it interacts with PIN/passkey.

11. **[docs/PLAN.md](./docs/PLAN.md)** — **Plan** tab (zero-based household pay plan):
    `plans` / `plan_lines`, admin-only plan RPCs, integer math in
    `src/lib/planMath.ts` (BigInt cents + basis points, shared vectors with SQL),
    UI in `src/features/plan/`, and the planned link that feeds one Auto-bucket rule.

12. **[docs/DEMO.md](./docs/DEMO.md)** — **Try the demo**: per-visitor anonymous
    households (`start_demo` / `end_demo`, `families.demo_expires_at`), the seed,
    and the abuse/cost guards. A change that breaks the seed fails
    `tests/db/demo.test.ts`; update the seed with it.

13. **[docs/DATA_RIGHTS.md](./docs/DATA_RIGHTS.md)** — Settings → **Your data**:
    JSON export (`export_household_data`, RLS-scoped), **Delete household**
    (account owner; deletes every login via `_delete_families`) and **Leave
    household** (other adults). Both deletes need a sign-in in the last 10
    minutes. New household tables people would expect back go in the export.

14. **[docs/GIFT_BUDGETS.md](./docs/GIFT_BUDGETS.md)** — **Gift budgets** (`gift_budgets`
    flag) under the Plan's Notes: per-person gift lists with tag #, status and
    a household bucket; `gift_budget_*` tables written by adults under RLS;
    integer math in `src/lib/giftBudgetMath.ts`.

## Operating principles for this codebase

- **Bump `package.json` version once per PR** (one step from current `main`; do
  not bump again while iterating on the same branch before merge). See
  [CONTRIBUTING.md § Bump version](./CONTRIBUTING.md#bump-packagejson-version-on-every-pr).
- **PR title includes the shipping version** — `v1.1.21: Short description`,
  matching the semver bumped in that PR (see CONTRIBUTING § Bump version).
- **Auto-merge and Auto-fix on by default.** Right after opening a PR, run
  `gh pr merge --auto --squash --delete-branch`, and turn on Auto-fix for the PR
  when the agent runs in the Claude Code desktop app (it fixes CI failures,
  conflicts and review comments until the PR merges). Merging to `main` promotes to
  production (Vercel + Deploy Supabase) once CI is green, so the human in the
  loop is the owner's go-ahead: open a PR only when the owner says to. Leave
  auto-merge off when the owner asks to try a preview first (see CONTRIBUTING
  § Branch workflow).
- **Keep the privacy policy truthful.** Any change that adds a data source,
  third-party service, tracker, or newly stored user field must update
  [`site/src/pages/privacy.astro`](./site/src/pages/privacy.astro) in the same
  PR. Flag-gated features (Bitcoin, `plaid`) only matter for
  households with the flag, but the policy should still name them accurately.
- **Realtime:** prefer narrow filters and route-scoped channels; app-shell watches
  (e.g. member removal) are fine — channels share one websocket per session. See
  [CONTEXT.md § Supabase Realtime](./CONTEXT.md#supabase-realtime).
- **Branch from current `main`.** One open PR at a time. After a merge:
  `git checkout main && git pull`, then `git checkout -b …` for the next task.
  Never continue on a merged branch or branch cut before the previous PR landed.
  See [CONTRIBUTING.md § One PR at a time](./CONTRIBUTING.md#one-pr-at-a-time--always-branch-from-current-main).
- **Tenant isolation.** Every domain table has a `family_id`. Every
  query, every RLS policy, every Edge Function must scope to one family.
  If you touch RLS or `auth_family_id()`, re-read the SECURITY WARNING
  at the top of
  [supabase/migrations/00000000000000_initial_schema.sql](./supabase/migrations/00000000000000_initial_schema.sql).
- **Household limits.** A new table that households add rows to gets a
  generous per-household limit: an `_enforce_row_limit` trigger (migration 120)
  plus a case in `tests/db/household_limits.test.ts`. See
  [CONTEXT.md § Household limits](./CONTEXT.md#household-limits).
- **The ledger identity is the contract.** Cash (linked banks + manual money
  sources) − credit card balances (linked or manual; see
  [docs/CREDIT_CARDS.md](./docs/CREDIT_CARDS.md)) = allocations +
  the unbucketed pool, derived in SQL (`member_float()` — code keeps `float`).
  **User-facing label:** **Unbucketed** (`FLOAT_LABEL` in `src/lib/brand.ts`).
  **User signal for “rebalance”:** negative red Unbucketed in the Buckets tab — not a
  separate integrity banner. **Operator ledger checks** (automated family-wide
  verification, `check-invariant`) are deferred until a possible paid SaaS;
  see CONTEXT.md § Data Integrity. Do not add a second user-facing alarm for
  normal bank-vs-bucket drift.
- **Product ↔ code naming:** Use one vocabulary for features — UI labels in
  `brand.ts` and schema/RPC names should mean the same thing (e.g. **Auto-bucket**
  → `auto_organize_*`); do not introduce parallel backend aliases. See
  [docs/AUTO_ORGANIZE.md § Naming](./docs/AUTO_ORGANIZE.md#naming).
- **Money writes only via RPCs.** `move_money` and `give_money`; extend
  `tests/db/` when changing balance logic. Amounts are **whole cents**: every
  money RPC calls `assert_whole_cents(p_amount)` (a new one must too), and
  amount inputs use `sanitizeAmountInput` (2 decimals max).
- **No subtitles or helper text.** Cut taglines, intros, hints, and secondary
  labels; if a screen needs one to make sense, fix the layout (clear labels, live
  values or previews, disabled options, icons). Allowed: field labels, a one-line
  empty state with its action, a confirm's consequence sentence, and facts that
  keep a number honest. See [docs/BRAND.md § Voice](./docs/BRAND.md#voice).
- **Sheets:** form/content sheets use `SheetHeader` (title + × close).
  Consequential actions (money, access, hard-to-undo state) confirm with
  `ConfirmSheet` (question title, one or two consequence sentences, Cancel +
  action) — not for trivial reversible edits. **A delete confirms when it loses
  something you'd want back** (a gift's name and price, money, notes, a
  person's list); one that loses nothing (a $0 bucket with no notes, an empty
  group) goes on one tap. Never `window.confirm`.
- **README / PWA marketing assets:** significant UI/UX changes to the
  captured surfaces require refreshing install screenshots
  (`npm run pwa:screenshots`) and the README demo GIF (`npm run pwa:gifs`) in
  the same PR when possible. The canonical surface list and commands live in
  [docs/MAINTENANCE.md § Regenerating README / PWA assets](./docs/MAINTENANCE.md#regenerating-readme--pwa-assets).
- **Layout stays put.** A state change (lock, rename, filter, typing, saving)
  must not move what the user is touching or rewrap text beside it: a control
  that drops out keeps its room (a blank grip or chevron column, a disabled
  option), a button whose label changes (Save → Saving…) wraps it in
  `StableLabel` so it keeps one width, and an error above a field still clears
  on a keystroke but keeps its room until the next try (`useFadingError`).
- **Ephemeral feedback:** use `toast` from `@/lib/toast` for action success/errors
  far from the user’s focus (toast sits below the top safe area app-wide); keep form
  validation inline. Short copy auto-dismisses after 7s; errors and long copy need
  manual dismiss (no countdown UI). A tap that does nothing on purpose (a locked
  cell) explains itself on the spot with `TapHint`, not a toast, which pushes
  the page down.
- **Child role is locked down.** A child must never be able to query
  family-pool balances, other members' balances, or other members'
  transactions. Validate this at the RLS layer, not the UI layer.
- **Server secrets stay on the server.** `TELLER_SIGNING_SECRET` and the
  Supabase service role key live in Edge Function env only — never
  prefixed with `VITE_`, never imported by client code.
- **Hosted database:** keep prod unlinked on dev machines; no bulk DELETE via CLI
  or agents. See `production-database.mdc` and [docs/MAINTENANCE.md § Production database](./docs/MAINTENANCE.md#production-database).
- **Hosted schema deploy:** add SQL under `supabase/migrations/`. On merge to
  `main`, **[Deploy Supabase](./.github/workflows/deploy-supabase.yml)** runs
  `supabase db push` after green CI — **do not** tell the user to run `db push`
  manually after merge. If the site looks ahead of the DB, check GitHub Actions
  → **Deploy Supabase** or Supabase → **Database → Migrations** (a failed
  deploy also opens a `Deploy Supabase failed on main` issue). Manual
  `link` / `db push` is emergency fallback only ([CONTRIBUTING § Deploying backend changes](./CONTRIBUTING.md#deploying-backend-changes)).
  **`FAST_DEPLOY`** (Actions variable, off by default) makes merges deploy
  without waiting for CI on `main`; check `gh variable list` before assuming the
  deploy is CI-gated, and remind the owner to turn it off when the task is done
  ([MAINTENANCE § Fast deploy](./docs/MAINTENANCE.md#fast-deploy-temporary-switch)).
  Never flip it on your own.
- **Database backups.** [`db-backup.yml`](./.github/workflows/db-backup.yml) runs
  nightly: encrypted `pg_dump` → private Cloudflare R2 bucket → restore check. Its
  secrets (`BACKUP_DATABASE_URL`, `BACKUP_ENCRYPTION_KEY`, `R2_*`) are Actions-only;
  never print them or paste them into chat. Keep the size caps and failure issue
  intact (they are the cost guard), and update the privacy page if what is stored
  changes. Details and restore steps: [MAINTENANCE § Database backups](./docs/MAINTENANCE.md#database-backups).
- **Error reports.** Production crashes are reported anonymously
  (`src/lib/errorReports.ts` → `report_client_error`, scrubbed and rate-limited
  in SQL) and read in the Supabase dashboard; a daily workflow posts only the
  counts to the `Error report` issue. Never send a session, ids or user-entered
  text with a report, and never publish report text (the repo is public);
  a new app route goes in `report_client_error`'s route list; keep the
  privacy page in step. See
  [MAINTENANCE § Error reports](./docs/MAINTENANCE.md#error-reports).
- **Auth sign-in routing.** Post-sign-out paths and email vs PIN preference
  live in [`src/lib/authNavigation.ts`](./src/lib/authNavigation.ts) and
  [`src/lib/signInPreference.ts`](./src/lib/signInPreference.ts). Use router
  `state` (e.g. `preferEmailSignIn`) for explicit user choices — not overloaded
  query params.

## Where to put new code

| Concern                         | Location                              |
| ------------------------------- | ------------------------------------- |
| Reusable UI primitives          | `src/components/ui/`                  |
| App shell, nav, layouts         | `src/components/layout/`              |
| Auth flows (login, PIN, biometric) | `src/features/auth/`               |
| Buckets list + move flow        | `src/features/buckets/` |
| Auto-bucket | `src/features/buckets/` + `src/lib/autoOrganize.ts`, `autoOrganizeCadence.ts`; [docs/AUTO_ORGANIZE.md](./docs/AUTO_ORGANIZE.md) |
| Plan tab | `src/features/plan/` (`PlanSection` container, `PlanTable`, `PlanSheets`, `planCells`) + `src/lib/plan.ts` (data, RPCs, view prefs) |
| Gift budgets | `src/features/giftBudgets/` (`GiftBudgetsSection` mounted by `PlanSection`, `GiftBudgetSheets`) + `src/lib/giftBudgets.ts` (data) + `src/lib/giftBudgetMath.ts` (pure, BigInt); [docs/GIFT_BUDGETS.md](./docs/GIFT_BUDGETS.md) |
| Plan math (pure, BigInt) | `src/lib/planMath.ts` + `planMathVectors.ts` (shared with `tests/db/plan.test.ts`); [docs/PLAN.md](./docs/PLAN.md) |
| Give money flow                 | `src/features/give/` |
| Hide amounts + Peek FAB         | `HideAmountsProvider`, `HideAmountsPeekFab` (fixed), `HideAmountsPeekSheetAnchor` in `Sheet`, `hideAmountsPeekLogic.ts` |
| Transaction history             | `src/features/history/`               |
| Account linking (SimpleFIN; quiesced Teller) | `src/features/admin/` (`accounts/` holds the read-only Bank activity view); provider dispatch in `src/lib/bankProviders.ts`; [docs/BANK_PROVIDERS.md](./docs/BANK_PROVIDERS.md) |
| Admin / family management       | `src/features/admin/`                 |
| Supabase client / Teller helpers / invariant helper | `src/lib/` (`auth.tsx`, `buckets.ts`, `accounts.ts`, …) |
| Shared React hooks              | `src/hooks/`                          |
| User-facing copy                | `src/lib/brand/<feature>.ts` (import via `@/lib/brand`) |
| Unit tests (Vitest)             | `src/**/*.test.ts` (colocate with code) |
| DB-mirrored TS types (generated) | `src/types/database.ts`              |
| SQL migrations                  | `supabase/migrations/`                |
| Edge Functions (Deno runtime)   | `supabase/functions/<name>/index.ts`  |
| Marketing site (static, Astro)  | `site/` — own `package.json`; [MAINTENANCE § Marketing site](./docs/MAINTENANCE.md#marketing-site) |

Use the `@/` alias for absolute imports from `src/`.

## Testing

- **`npm test`** — unit tests (fast, no Docker).
- **`npm run db:seed`** / **`npm run db:reset:seed -- <scenario>`** — local Docker
  demo data only (`scripts/seed/`; see [docs/MAINTENANCE.md § Local database scenarios](./docs/MAINTENANCE.md#local-database-scenarios)). CI
  does not run seeds.
- **`npm run test:db`** — database tests (needs `npm run db:start`): RLS in
  `tests/db/rls.test.ts`, `move_money` in `move_money.test.ts`, `give_money`
  in `give_money.test.ts`, transaction visibility in `transactions.test.ts`,
  SimpleFIN credential lockdown in `simplefin.test.ts`.
- **`npm run test:e2e`** — Playwright smoke (Docker + local Supabase).
- **`npm run check:full`** — lint + unit + db tests + build (no e2e).
- When changing RLS or money RPCs, extend the matching file under `tests/db/`.
  Colocate unit tests as `src/**/*.test.ts`.

## Update this file

When a new convention emerges that future sessions need to know about,
add it here or, if it's file-pattern specific, add a new rule in
`.cursor/rules/`.
