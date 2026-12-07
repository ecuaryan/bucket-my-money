import { useSyncExternalStore } from 'react'

/**
 * Demo mode ("Try the demo", docs/DEMO.md): an anonymous visitor's own
 * pre-filled household. Decided once per page load, before the Supabase client
 * is created (supabase.ts), so a demo never shares a session with a real
 * sign-in in the same browser:
 *
 * - Opening /demo marks this tab as a demo tab (sessionStorage); the flag
 *   survives reloads and in-app navigation, and leaving the demo clears it.
 *   Inside the marketing site's frame the flag has its own key: the frame
 *   shares sessionStorage with later top-level visits to the app in the same
 *   tab (same site), and those must not open in demo mode.
 * - The demo session lives in localStorage under its own key, so a visitor who
 *   comes back to /demo picks up where they left off until the demo expires.
 *   Real sessions keep their sessionStorage key and 60-second background
 *   policy; none of that applies to a demo, which holds no real data.
 */

export const DEMO_PATH = '/demo'
export const DEMO_AUTH_STORAGE_KEY = 'bucketmymoney-demo-auth'

function isFramed(): boolean {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

const DEMO_TAB_FLAG =
  typeof window !== 'undefined' && isFramed() ? 'bucketmymoney:demo-frame' : 'bucketmymoney:demo-tab'

export function detectDemoMode(pathname: string, readFlag: () => string | null): boolean {
  if (pathname === DEMO_PATH) return true
  return readFlag() === '1'
}

function computeIsDemo(): boolean {
  if (typeof window === 'undefined') return false
  const pathname = window.location.pathname
  let isDemo: boolean
  try {
    isDemo = detectDemoMode(pathname, () => sessionStorage.getItem(DEMO_TAB_FLAG))
    if (isDemo) sessionStorage.setItem(DEMO_TAB_FLAG, '1')
  } catch {
    isDemo = pathname === DEMO_PATH
  }
  return isDemo
}

/** True for the whole page load when this tab is in the demo. */
export const IS_DEMO: boolean = computeIsDemo()

function clearDemoTabFlag(): void {
  try {
    sessionStorage.removeItem(DEMO_TAB_FLAG)
  } catch {
    // private mode
  }
}

export function clearDemoAuthStorage(): void {
  try {
    localStorage.removeItem(DEMO_AUTH_STORAGE_KEY)
    localStorage.removeItem(`${DEMO_AUTH_STORAGE_KEY}-user`)
  } catch {
    // private mode
  }
}

/** Demo auth storage: localStorage, so a demo survives closing the tab. */
export const demoAuthStorage = {
  getItem(key: string): string | null {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  setItem(key: string, value: string): void {
    try {
      localStorage.setItem(key, value)
    } catch {
      // private mode / restricted storage
    }
  },
  removeItem(key: string): void {
    try {
      localStorage.removeItem(key)
    } catch {
      // private mode / restricted storage
    }
  },
}

/**
 * Leave the demo for a real page (sign-up, sign-in). A full page load so the
 * Supabase client starts over in real mode. Inside the marketing site's
 * embedded demo, the target opens in the whole window instead of the frame.
 */
export function leaveDemoTo(path: string): void {
  clearDemoTabFlag()
  const url = new URL(path, window.location.origin).toString()
  if (isFramed()) {
    window.open(url, '_top')
    return
  }
  window.location.assign(url)
}

/** Start a fresh demo: a full load of /demo with the old session gone. */
export function restartDemo(): void {
  clearDemoAuthStorage()
  window.location.assign(DEMO_PATH)
}

// Why the demo could not start (busy, too many from this network, offline…),
// shown in place of the app. Set by the auth provider, read by RequireAuth.
let startError: string | null = null
const listeners = new Set<() => void>()

export function setDemoStartError(message: string | null): void {
  startError = message
  for (const listener of listeners) listener()
}

export function useDemoStartError(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => startError,
    () => null,
  )
}
