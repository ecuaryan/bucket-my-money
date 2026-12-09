import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from '@/lib/auth'
import {
  registryDefaults,
  resolveFeatureFlags,
  type FeatureFlagKey,
  type FeatureFlags,
} from '@/lib/featureFlags'
import { fetchFeatureFlags } from '@/lib/featureFlagsData'
import {
  readFeatureFlagsCache,
  writeFeatureFlagsCache,
} from '@/lib/featureFlagsCache'

const FeatureFlagsContext = createContext<FeatureFlags | null>(null)
/** True once the flags are this household's own (cached or fetched), not defaults. */
const FeatureFlagsReadyContext = createContext(false)

/**
 * Feature flags for the signed-in household. Owner-controlled and read-only:
 * the app owner sets rows in Supabase; the client only reads them to decide
 * what to render (see docs/FEATURE_FLAGS.md).
 *
 * Designed to never add latency for anyone:
 *  - Seeds synchronously from the localStorage cache (or registry defaults),
 *    so the first render is instant and never awaits the network.
 *  - Fetches in the background and only then reconciles — nothing gates on it.
 *  - Holds the last resolved value across a null familyId (session
 *    revalidation) or a transient fetch failure, so a gated feature never
 *    flickers off (same stability concern as GiveRecipientsProvider/navTabs).
 *  - No Realtime subscription: flags change rarely and only for the owner's
 *    household, so a load/reload pickup keeps per-session cost at zero.
 */
function useFeatureFlagsState(): { flags: FeatureFlags; ready: boolean } {
  const auth = useAuth()
  const member = auth.status === 'signedIn' ? auth.member : null
  const familyId = member?.family_id ?? null

  const [flags, setFlags] = useState<FeatureFlags>(registryDefaults)
  const [ready, setReady] = useState(false)

  // Seed from cache the moment a household is known — instant, synchronous,
  // no network. Keeps the last value if familyId is briefly null.
  useEffect(() => {
    if (!familyId) return
    const cached = readFeatureFlagsCache(familyId)
    if (cached) {
      setFlags(cached)
      setReady(true)
    }
  }, [familyId])

  const loadFlags = useCallback(async () => {
    if (!familyId) return // hold last value during revalidation
    try {
      const resolved = resolveFeatureFlags(await fetchFeatureFlags())
      setFlags(resolved)
      writeFeatureFlagsCache(familyId, resolved)
    } catch (err) {
      // Keep the last good value — never collapse to defaults, which would
      // flicker a gated feature off for the owner's household.
      console.error('Feature-flag refresh failed; keeping last flags', err)
    }
    // Settled either way: a failed first fetch stays on the defaults.
    setReady(true)
  }, [familyId])

  useEffect(() => {
    void loadFlags()
  }, [loadFlags])

  return { flags, ready }
}

export function FeatureFlagsProvider({ children }: { children: ReactNode }) {
  const { flags, ready } = useFeatureFlagsState()
  return (
    <FeatureFlagsContext.Provider value={flags}>
      <FeatureFlagsReadyContext.Provider value={ready}>{children}</FeatureFlagsReadyContext.Provider>
    </FeatureFlagsContext.Provider>
  )
}

/**
 * Whether the flags have settled for this household (cached or fetched), not
 * registry defaults. Rendering never waits on it; use it only before undoing
 * something a flag might allow, like leaving a tab a deep link asked for.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useFeatureFlagsReady(): boolean {
  return useContext(FeatureFlagsReadyContext)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFeatureFlags(): FeatureFlags {
  const value = useContext(FeatureFlagsContext)
  if (!value) {
    throw new Error('useFeatureFlags must be used within a FeatureFlagsProvider')
  }
  return value
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFeatureFlag(key: FeatureFlagKey): boolean {
  return useFeatureFlags()[key]
}

// Re-export for convenience so consumers can import the key type from the hook.
export type { FeatureFlagKey }
