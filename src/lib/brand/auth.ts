/** User-facing copy — Sign-in: email, join code, PIN. Import from `@/lib/brand`. */

import { householdAdminLabel } from './core'

export const LOGIN_NEW_HERE = 'New here?'

export const LOGIN_GET_STARTED = 'Get started'

export const LOGIN_OR = 'or'
export const LOGIN_LAST_USED = 'Last used'

export const LEGAL_PRIVACY = 'Privacy'
export const LEGAL_TERMS = 'Terms'
export const LEGAL_HELP = 'Help'

export const PRIVACY_URL = 'https://bucketmymoney.com/privacy'
export const TERMS_URL = 'https://bucketmymoney.com/terms'
export const CONTACT_URL = 'https://bucketmymoney.com/contact'

export const LOGIN_CONTINUE_GOOGLE = 'Continue with Google'

export const LOGIN_CONTINUE_APPLE = 'Continue with Apple'

export const LOGIN_OAUTH_ERROR = 'Couldn’t start sign-in. Try again or use email.'

export const LOGIN_SIGNUP_TITLE = 'Create your account'

/** After sign-up when email confirmation is required before first sign-in. */
export const LOGIN_SIGNUP_SUCCESS =
  'Account created. Check your email to confirm, then sign in below.'

export const LOGIN_SHARED_TITLE = 'Have a join code?'

// Reads as the shared-household path so it does not collide with the personal
// "PIN" button on the email/password page.
export const LOGIN_SHARED_CTA = 'Enter a join code →'

export const JOIN_CODE_LABEL = 'Join code'

export const JOIN_CODE_ENTER_PROMPT = 'Enter your join code.'

export const PIN_JOIN_PAGE_TITLE = 'Join your household'

export const PIN_JOIN_PAGE_SUBTITLE =
  'Enter the join code from Admin (or scan the QR there).'

export const PIN_UNBIND_JOIN_CODE_LINK = 'Use a different join code'

export const PIN_UNBIND_JOIN_CODE_SHEET_TITLE = 'Use a different join code?'

export const PIN_UNBIND_JOIN_CODE_SHEET_BODY =
  'This device forgets the join code. Signing in here again will need it from Admin.'

export const PIN_UNBIND_JOIN_CODE_CONFIRM = 'Forget this code'

export const PIN_HOUSEHOLD_LOAD_ERROR_TITLE = 'Couldn’t load household'

/** Name of the PIN sign-in screen (its subtitle, and links to it). */
export const PIN_SIGN_IN_LABEL = 'PIN sign-in'

export const PIN_PICK_MEMBER_SUBTITLE = 'Who’s signing in?'

export const SIGNING_YOU_IN = 'Signing you in…'

export const PIN_MEMBER_NOT_SET_LABEL = 'PIN not set yet'

export function pinPickerPendingLead(
  adminName: string | null | undefined,
  everyoneWaiting: boolean,
): string {
  const admin = householdAdminLabel(adminName)
  if (everyoneWaiting) {
    return `Waiting for ${admin} to set your PIN.`
  }
  return `Waiting for ${admin} to set remaining PINs.`
}

export function pinNoMembersYet(adminName: string | null | undefined): string {
  return `No household members yet. Ask ${householdAdminLabel(adminName)} to add you and set your PIN.`
}

// Biometric (passkey) unlock. Apple devices call it Face ID / Touch ID; Android
// and Windows unlock the same passkey with a fingerprint or face scan, so they
// get the generic name. Pass IS_APPLE_DEVICE from '@/lib/appleDevice'.

/** Button and heading: "Unlock with Face ID / Touch ID". */
export function biometricUnlockLabel(apple: boolean): string {
  return apple ? 'Unlock with Face ID / Touch ID' : 'Unlock with fingerprint or face'
}

/** Screen-reader label for the unlock button (no slash to read aloud). */
export function biometricUnlockAriaLabel(apple: boolean): string {
  return apple ? 'Unlock with Face ID or Touch ID' : 'Unlock with fingerprint or face'
}

/** PIN screen subtitle when the member can use either. */
export function biometricOrPinSubtitle(apple: boolean): string {
  return apple
    ? 'Use Face ID / Touch ID, or enter your PIN'
    : 'Use fingerprint or face, or enter your PIN'
}

/** Status line on a member row when biometric is the method that works. */
export function biometricStatusLabel(apple: boolean): string {
  return apple ? 'Face ID / Touch ID' : 'Fingerprint or face'
}

/** Settings → Biometric unlock card body. */
export function biometricSettingsBody(apple: boolean, enrolledHere: boolean): string {
  const name = apple ? 'Face ID / Touch ID' : 'fingerprint or face unlock'
  return enrolledHere
    ? `${apple ? name : 'Fingerprint or face unlock'} is on for this device. Open the app and unlock without typing your PIN or password.`
    : `Use ${name} to open the app on this device without typing your PIN or password. Only turn this on for your own device.`
}

/** Settings → PIN: the account owner removes theirs (they keep email + password). */
export const PIN_REMOVE_TITLE = 'Remove your PIN?'
export const PIN_REMOVE_BODY = 'Signing in on shared devices will need your email and password.'
export const PIN_REMOVE_CONFIRM = 'Remove'
