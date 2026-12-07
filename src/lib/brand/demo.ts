/** User-facing copy — Try the demo (docs/DEMO.md). Import from `@/lib/brand`. */

/** Header badge so a demo is never mistaken for someone's real money. */
export const DEMO_BADGE_LABEL = 'Demo'

/** Same words as the marketing site's sign-up buttons. */
export const DEMO_SIGN_UP_LABEL = 'Get started'

export const DEMO_RESET_LABEL = 'Start over'
export const DEMO_RESET_CONFIRM_TITLE = 'Start the demo over?'
export const DEMO_RESET_CONFIRM_BODY = 'Everything you changed in this demo is erased.'
export const DEMO_RESETTING_LABEL = 'Starting over…'

/** Tapped something a demo can't do (bank links, PINs, passkeys, members). */
export const DEMO_NOT_AVAILABLE = 'Not in the demo'

export const DEMO_START_FAILED = "Couldn't start the demo."
export const DEMO_TRY_AGAIN = 'Try again'

/**
 * Messages start_demo() raises that are safe to show as-is (migration 123).
 * Anything else becomes DEMO_START_FAILED.
 */
export const DEMO_SERVER_MESSAGES: readonly string[] = [
  'The demo is busy right now. Try again later.',
  'Too many demos from this network. Try again in an hour.',
]
