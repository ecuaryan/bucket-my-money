import type { EmailOtpType } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

/**
 * Auth emails (sign-up confirmation, password reset) link straight to the app:
 * `https://app.bucketmymoney.com/login/reset?token_hash=…&type=recovery`.
 * The app trades the token for a session here, so the email never links to
 * the Supabase project's own domain (a mismatch with the sender that spam
 * filters weigh). Templates: `supabase/templates/`; see docs/MAINTENANCE.md
 * § Auth email.
 *
 * Older emails still carry Supabase's `/auth/v1/verify` link, which returns
 * with the session in the URL hash; `detectSessionInUrl` keeps handling those.
 */

const EMAIL_LINK_TYPES: readonly EmailOtpType[] = [
  'email',
  'signup',
  'recovery',
  'invite',
  'magiclink',
  'email_change',
]

export type EmailLinkToken = { tokenHash: string; type: EmailOtpType }

export function readEmailLinkToken(search: string): EmailLinkToken | null {
  const params = new URLSearchParams(search)
  const tokenHash = params.get('token_hash')
  const type = params.get('type') as EmailOtpType | null
  if (!tokenHash || !type || !EMAIL_LINK_TYPES.includes(type)) return null
  return { tokenHash, type }
}

/** The current URL without the one-time token, so a reload or share can't reuse it. */
export function urlWithoutEmailLinkToken(href: string): string {
  const url = new URL(href)
  url.searchParams.delete('token_hash')
  url.searchParams.delete('type')
  return `${url.pathname}${url.search}${url.hash}`
}

async function verifyEmailLinkFromUrl(): Promise<void> {
  if (typeof window === 'undefined') return
  const token = readEmailLinkToken(window.location.search)
  if (!token) return
  window.history.replaceState(
    window.history.state,
    '',
    urlWithoutEmailLinkToken(window.location.href),
  )
  // A used or expired link leaves no session; the page the link opened shows
  // its own signed-out state (Reset password: "Link expired").
  // verifyOtp emits PASSWORD_RECOVERY for a reset link, SIGNED_IN otherwise.
  await supabase.auth.verifyOtp({ token_hash: token.tokenHash, type: token.type })
}

let pending: Promise<void> | null = null

/**
 * Verifies an email link in the URL once per page load. Await it before the
 * first `getSession()` so a page doesn't paint signed-out while it runs.
 */
export function emailLinkVerified(): Promise<void> {
  pending ??= verifyEmailLinkFromUrl().catch(() => undefined)
  return pending
}
