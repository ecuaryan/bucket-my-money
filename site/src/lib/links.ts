/**
 * Where the app lives: app.bucketmymoney.com (the marketing site is on the
 * apex). Override with PUBLIC_APP_URL for previews or local testing.
 */
const APP_URL = (import.meta.env.PUBLIC_APP_URL ?? 'https://app.bucketmymoney.com').replace(/\/$/, '')

export const SIGN_UP_URL = `${APP_URL}/signup`
export const SIGN_IN_URL = `${APP_URL}/login`
/** Starts a private demo household (docs/DEMO.md); keep links to it nofollow. */
export const DEMO_URL = `${APP_URL}/demo`
/** The public source repository. */
export const SOURCE_URL = 'https://github.com/ecuaryan/bucket-my-money'
