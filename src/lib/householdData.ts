import {
  clearBiometricBinding,
  clearBoundFamily,
  clearDeviceMember,
  getBiometricBinding,
  getDeviceMember,
} from '@/lib/familyDevice'
import { clearLastPinMemberId, getLastPinMemberId } from '@/lib/lastPinMember'
import { supabase } from '@/lib/supabase'

/**
 * Settings → Your data: export, delete household, leave household
 * (migration 128, docs/DATA_RIGHTS.md). The server is the authority on every
 * rule; the checks here only pick which sheet to show first.
 */

/** Same window as `_signed_in_recently()` in SQL. */
export const RECENT_SIGN_IN_MS = 10 * 60_000

/** SQLSTATE delete_household / leave_household raise for a stale sign-in. */
const REAUTH_SQLSTATE = '28000'

/** Latest `amr` sign-in time in an access token, in ms (null when unreadable). */
export function signedInAtMs(accessToken: string): number | null {
  try {
    const payload = accessToken.split('.')[1]
    if (!payload) return null
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(atob(base64)) as { amr?: unknown }
    if (!Array.isArray(claims.amr)) return null
    const times = claims.amr
      .map((a) => (a as { timestamp?: unknown })?.timestamp)
      .filter((t): t is number => typeof t === 'number' && Number.isFinite(t))
    return times.length > 0 ? Math.max(...times) * 1000 : null
  } catch {
    return null
  }
}

export function signedInRecently(accessToken: string, nowMs: number): boolean {
  const at = signedInAtMs(accessToken)
  return at !== null && nowMs - at <= RECENT_SIGN_IN_MS
}

/** Typed confirmation: ignores case and surrounding spaces (phones auto-capitalize). */
export function typedConfirmMatches(typed: string, word: string): boolean {
  return typed.trim().toUpperCase() === word.toUpperCase()
}

/** `bucket-my-money-2026-12-07.json`, in the viewer's own calendar. */
export function exportFileName(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `bucket-my-money-${y}-${m}-${d}.json`
}

export async function downloadHouseholdData(): Promise<void> {
  const { data, error } = await supabase.rpc('export_household_data')
  if (error) throw error
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = exportFileName(new Date())
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Some browsers start the download after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export type DeleteOutcome = 'done' | 'reauth'

async function runDelete(
  rpc: 'delete_household' | 'leave_household',
): Promise<DeleteOutcome> {
  const { error } = await supabase.rpc(rpc)
  if (!error) return 'done'
  if (error.code === REAUTH_SQLSTATE) return 'reauth'
  throw error
}

export const deleteHousehold = () => runDelete('delete_household')
export const leaveHousehold = () => runDelete('leave_household')

/** The household is gone: this device should no longer offer it at sign-in. */
export function forgetHouseholdOnDevice(): void {
  clearBoundFamily()
  clearBiometricBinding()
  clearDeviceMember()
  clearLastPinMemberId()
}

/**
 * The member left: drop what points at them, keep the household link so the
 * device still signs in everyone else (a shared family tablet).
 */
export function forgetMemberOnDevice(memberId: string): void {
  if (getBiometricBinding()?.memberId === memberId) clearBiometricBinding()
  if (getDeviceMember()?.memberId === memberId) clearDeviceMember()
  if (getLastPinMemberId() === memberId) clearLastPinMemberId()
}
