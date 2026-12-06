import { DEMO_SERVER_MESSAGES, DEMO_START_FAILED } from '@/lib/brand'
import { setDemoStartError } from '@/lib/demoMode'
import { supabase } from '@/lib/supabase'

/** The visitor's time zone, so Auto-bucket days land on their calendar. */
function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined
  } catch {
    return undefined
  }
}

/** Show start_demo's own refusals as-is; anything else gets the generic line. */
export function demoStartErrorMessage(message: string | undefined): string {
  return message && DEMO_SERVER_MESSAGES.includes(message) ? message : DEMO_START_FAILED
}

/**
 * Build this anonymous visitor's demo household (start_demo, migration 123).
 * Idempotent server-side. On failure records why for RequireAuth to show.
 */
export async function startDemoHousehold(): Promise<boolean> {
  const { error } = await supabase.rpc('start_demo', { p_timezone: browserTimeZone() })
  if (error) {
    console.error('start_demo failed', error)
    setDemoStartError(demoStartErrorMessage(error.message))
    return false
  }
  setDemoStartError(null)
  return true
}

/** Sign in anonymously for /demo; the auth provider then builds the household. */
export async function signInForDemo(): Promise<void> {
  const { error } = await supabase.auth.signInAnonymously()
  if (error) {
    console.error('anonymous sign-in failed', error)
    setDemoStartError(DEMO_START_FAILED)
  }
}

/** Delete this demo household and its anonymous user (end_demo). */
export async function endDemoHousehold(): Promise<void> {
  const { error } = await supabase.rpc('end_demo')
  if (error) throw error
}
