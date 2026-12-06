// Demo households (docs/DEMO.md) belong to anonymous sessions. No Edge
// Function serves them: the demo never links a bank, sets a PIN or passkey,
// or adds a member, so every caller check refuses an anonymous user before
// it looks anything up.

import { jsonResponse } from './http.ts'

export function isAnonymousUser(user: { is_anonymous?: boolean } | null | undefined): boolean {
  return user?.is_anonymous === true
}

export function demoDeniedResponse(): Response {
  return jsonResponse({ error: 'Not available in the demo', code: 'demo' }, 403)
}
