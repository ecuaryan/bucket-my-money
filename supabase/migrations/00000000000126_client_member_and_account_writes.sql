-- =====================================================================
-- Signed-in users can no longer insert members or accounts, or rewrite
-- account columns other than the owner.
--
-- Since demo households (migration 123), anyone can be the admin of a
-- household with no account, so admin-only write policies have to be
-- safe even when a stranger holds them.
--
-- 1) family_members INSERT. RLS checked only "admin, own household", and every
--    column was insertable, user_id and pin_hash included. An admin could
--    insert a member pointing at another person's login with a PIN of their
--    choosing, then pin-login as that member: member_session_lookup reads the
--    login's email and issueSessionForMember mints that person's session.
--    The unique user_id index (migration 103) stopped this for anyone who
--    already has a household, but not for a login that has none yet (a
--    Google/Apple sign-in before bootstrap_oauth_household).
--    The app never inserts members directly: create-member (service role),
--    handle_new_user, bootstrap_oauth_household and start_demo (definer) do.
--
-- 2) accounts INSERT and UPDATE. Every column was writable, the provider
--    links included (simplefin_connection_id, plaid_item_id, …). Scheduled bank
--    refreshes pick accounts by connection or item id, so a row pointing at
--    another household's connection would be refreshed with that household's
--    balance. The app writes accounts through add_manual_account /
--    update_manual_account (definer) and the bank Edge Functions (service
--    role); the only direct write is choosing an account's owner.
-- =====================================================================

drop policy if exists family_members_insert_admin on public.family_members;
revoke insert on public.family_members from anon, authenticated;

drop policy if exists accounts_insert_admin on public.accounts;
revoke insert on public.accounts from anon, authenticated;

revoke update on public.accounts from anon, authenticated;
grant update (owner_member_id) on public.accounts to authenticated;
