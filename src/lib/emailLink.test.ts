import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))

import { readEmailLinkToken, urlWithoutEmailLinkToken } from './emailLink'

describe('readEmailLinkToken', () => {
  it('reads a reset link', () => {
    expect(readEmailLinkToken('?token_hash=abc&type=recovery')).toEqual({
      tokenHash: 'abc',
      type: 'recovery',
    })
  })

  it('reads a sign-up confirmation link', () => {
    expect(readEmailLinkToken('?token_hash=abc&type=email')).toEqual({
      tokenHash: 'abc',
      type: 'email',
    })
  })

  it('ignores a URL without both parts or with an unknown type', () => {
    expect(readEmailLinkToken('')).toBeNull()
    expect(readEmailLinkToken('?token_hash=abc')).toBeNull()
    expect(readEmailLinkToken('?type=recovery')).toBeNull()
    expect(readEmailLinkToken('?token_hash=abc&type=sms')).toBeNull()
    expect(readEmailLinkToken('?signup=1')).toBeNull()
  })
})

describe('urlWithoutEmailLinkToken', () => {
  it('drops the token and keeps everything else', () => {
    expect(
      urlWithoutEmailLinkToken(
        'https://app.bucketmymoney.com/login/reset?token_hash=abc&type=recovery&x=1#y',
      ),
    ).toBe('/login/reset?x=1#y')
    expect(urlWithoutEmailLinkToken('https://app.bucketmymoney.com/?token_hash=abc&type=email')).toBe('/')
  })
})
