import { describe, expect, it, vi } from 'vitest'

const rpc = vi.fn()
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }))

import {
  deleteHousehold,
  exportFileName,
  leaveHousehold,
  RECENT_SIGN_IN_MS,
  signedInAtMs,
  signedInRecently,
  typedConfirmMatches,
} from '@/lib/householdData'

function token(claims: unknown): string {
  const b64url = (v: unknown) =>
    btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${b64url({ alg: 'HS256' })}.${b64url(claims)}.sig`
}

const NOW = Date.UTC(2026, 11, 7, 12, 0, 0)
const secondsAgo = (s: number) => Math.floor((NOW - s * 1000) / 1000)

describe('signedInAtMs', () => {
  it('reads the latest amr timestamp', () => {
    const t = token({
      amr: [
        { method: 'password', timestamp: secondsAgo(86_400) },
        { method: 'otp', timestamp: secondsAgo(30) },
      ],
    })
    expect(signedInAtMs(t)).toBe(secondsAgo(30) * 1000)
  })

  it('returns null for tokens it cannot read', () => {
    expect(signedInAtMs('')).toBeNull()
    expect(signedInAtMs('not-a-jwt')).toBeNull()
    expect(signedInAtMs(token({}))).toBeNull()
    expect(signedInAtMs(token({ amr: [{ method: 'password', timestamp: 'soon' }] }))).toBeNull()
  })
})

describe('signedInRecently', () => {
  it('matches the server window', () => {
    expect(RECENT_SIGN_IN_MS).toBe(10 * 60_000)
    expect(signedInRecently(token({ amr: [{ method: 'password', timestamp: secondsAgo(60) }] }), NOW)).toBe(true)
    expect(signedInRecently(token({ amr: [{ method: 'password', timestamp: secondsAgo(11 * 60) }] }), NOW)).toBe(false)
    expect(signedInRecently('garbage', NOW)).toBe(false)
  })
})

describe('exportFileName', () => {
  it('uses the local calendar date', () => {
    expect(exportFileName(new Date(2026, 0, 5, 23, 59))).toBe('bucket-my-money-2026-01-05.json')
  })
})

describe('deleteHousehold / leaveHousehold', () => {
  it('maps a stale sign-in to reauth and rethrows anything else', async () => {
    rpc.mockResolvedValueOnce({ error: null })
    expect(await deleteHousehold()).toBe('done')
    expect(rpc).toHaveBeenLastCalledWith('delete_household')

    rpc.mockResolvedValueOnce({ error: { code: '28000', message: 'Sign in again to continue' } })
    expect(await leaveHousehold()).toBe('reauth')
    expect(rpc).toHaveBeenLastCalledWith('leave_household')

    const refused = { code: '42501', message: 'Only the account owner can delete the household' }
    rpc.mockResolvedValueOnce({ error: refused })
    await expect(deleteHousehold()).rejects.toBe(refused)
  })
})

describe('typedConfirmMatches', () => {
  it('accepts the word in any case with stray spaces', () => {
    expect(typedConfirmMatches('DELETE', 'DELETE')).toBe(true)
    expect(typedConfirmMatches(' delete ', 'DELETE')).toBe(true)
    expect(typedConfirmMatches('Delete', 'DELETE')).toBe(true)
  })

  it('rejects anything else', () => {
    expect(typedConfirmMatches('', 'DELETE')).toBe(false)
    expect(typedConfirmMatches('DELET', 'DELETE')).toBe(false)
    expect(typedConfirmMatches('DELETE IT', 'DELETE')).toBe(false)
  })
})
