import { describe, expect, it } from 'vitest'
import { isAppleDevice } from '@/lib/appleDevice'
import {
  biometricOrPinSubtitle,
  biometricSettingsBody,
  biometricStatusLabel,
  biometricUnlockAriaLabel,
  biometricUnlockLabel,
} from '@/lib/brand'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const IPAD_DESKTOP_MODE =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

describe('isAppleDevice', () => {
  it('is true on iPhone and on iPad/Mac (Mac user agent)', () => {
    expect(isAppleDevice(IPHONE)).toBe(true)
    expect(isAppleDevice(IPAD_DESKTOP_MODE)).toBe(true)
  })

  it('is false on Android and Windows (AppleWebKit alone is not Apple)', () => {
    expect(isAppleDevice(ANDROID)).toBe(false)
    expect(isAppleDevice(WINDOWS)).toBe(false)
  })
})

describe('biometric copy', () => {
  it('names Face ID / Touch ID only on Apple devices', () => {
    expect(biometricUnlockLabel(true)).toBe('Unlock with Face ID / Touch ID')
    expect(biometricUnlockLabel(false)).toBe('Unlock with fingerprint or face')
    for (const s of [
      biometricUnlockLabel(false),
      biometricUnlockAriaLabel(false),
      biometricOrPinSubtitle(false),
      biometricStatusLabel(false),
      biometricSettingsBody(false, true),
      biometricSettingsBody(false, false),
    ]) {
      expect(s).not.toMatch(/Face ID|Touch ID/)
    }
  })
})
