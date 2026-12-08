/**
 * True on iPhone, iPad and Mac, where the platform unlock is Face ID or Touch ID.
 * iPadOS reports a Mac user agent, so "Macintosh" covers it. Elsewhere (Android,
 * Windows, Linux) the same passkey unlock is a fingerprint or face scan, so the
 * copy must not name Apple's features there.
 */
export function isAppleDevice(userAgent: string): boolean {
  return /iPhone|iPad|iPod|Macintosh/.test(userAgent)
}

export const IS_APPLE_DEVICE =
  typeof navigator !== 'undefined' && isAppleDevice(navigator.userAgent)
