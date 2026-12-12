# Your data: export, delete, leave

Settings → **Your data** (`YourDataSettingsCard`) lets people take their data
and go without writing to us. It sits at the bottom of Settings on purpose.

| Who | Download my data | Delete / leave |
| --- | --- | --- |
| Account owner | ✓ | **Delete household** |
| Co-admin, Shared | ✓ | **Leave household** |
| Kid | — | — (an admin removes them) |
| Demo visitor | ✓ | — (**Start over** is the demo's reset) |

Everything lives in migration 128 as plain SQL, like `end_demo` (migration
123): no Edge Function, and every rule is covered in
`tests/db/household_data.test.ts`.

## Export

`export_household_data()` returns one JSON document (`format:
"bucket-my-money-export"`, `version: 1`): household, members, money sources,
buckets, history, Auto-bucket rules with their lines, the Plan with its
lines and any open draft, Bitcoin entries, and gift budgets with their people and gifts. It is `SECURITY INVOKER`, so RLS scopes every row
exactly as the app's own reads do (history comes from `transactions_client`),
and each query also filters on `auth_family_id()`. It never includes PIN
hashes, join codes, auth user ids, bank credentials or provider ids. Kids are
refused. The client saves it as `bucket-my-money-YYYY-MM-DD.json`
(`src/lib/householdData.ts`).

When a new table holds household data people would expect back, add it to
the export (and to the test's secret-free check).

## Delete household

In the app the owner must type **DELETE** (any case) before the red button
unlocks, so two stray taps can't delete a household. Leave household keeps
the plain confirm: a leaver can rejoin with a join code.

`delete_household()`: account owner of a real (non-demo) household only. It
calls `_delete_families()`, which deletes the household (bank credentials in
`simplefin_connections`, `plaid_items` and `teller_enrollments` cascade with
it) and then every member's `auth.users` row, PIN-only kids and co-admins
included. A household deleted any other way (cascade from `families`) leaves
its logins behind; use `_delete_families()`.

No provider is called: SimpleFIN has no revoke API, and the Plaid Item is
left at Plaid (only the owner's household has the `plaid` flag; see
[BANK_PROVIDERS.md](./BANK_PROVIDERS.md)). The privacy page says how to
revoke SimpleFIN access on the Bridge.

No email is kept, so the same address (or Google account) can sign up again
right away as a new household.

## Leave household

`leave_household()`: any adult but the account owner. Deletes their member
row and their login. History keeps the `*_name` snapshots; member ids on
those rows go null, the same as when an admin removes someone.

Buckets and Auto-bucket rules the leaver owns move to the shared pool
(`owner_member_id` null) first. The app files adults' buckets under the pool
already, but older data or a direct API write can leave one owned by an
adult, and `member_float` counts it as pool money either way, so the move
changes no balance. Cascading them away instead would drop money into
Unbucketed with no history row, and a pool rule line pointing at one
(`auto_organize_lines.bucket_id` is `ON DELETE RESTRICT`) would make the leave
fail. A bucket whose name the pool already uses gets the leaver's name
appended (`_pool_bucket_name`). Their rules arrive **paused**: a rule someone
set up for themselves shouldn't keep moving household money on a schedule
after they leave, and an admin can resume it on purpose.

The `remove-member` Edge Function (an admin removing someone) still cascades
an adult's own buckets and can hit the same `RESTRICT`; not fixed yet.

## Fresh sign-in

Both deletes require a sign-in in the last 10 minutes
(`_signed_in_recently(auth.jwt())`): the newest `amr` timestamp in the access
token, which GoTrue sets at sign-in (password, Google, PIN or passkey magic
link) and keeps across token refreshes. A stale session gets SQLSTATE `28000`.
The client checks the same claim first (`signedInRecently`) and shows **Sign
in again to continue** instead of the confirm sheet; that button signs out.

After a successful delete the client clears this device (join code binding
for a deleted household, passkey binding, remembered member, page caches) and
reloads, without `signOut`, so the member-removal watch can't race it.
