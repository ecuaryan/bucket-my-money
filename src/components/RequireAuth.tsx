import { useEffect, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useMemberRemovalWatch } from '@/hooks/useMemberRemovalWatch'
import { useSessionValidityProbe } from '@/hooks/useSessionValidityProbe'
import MemberLoadError from '@/components/MemberLoadError'
import OrphanMemberNotice from '@/components/OrphanMemberNotice'
import SessionGateShell from '@/components/SessionGateShell'
import { useAuth } from '@/lib/auth'
import {
  isAppBackgroundExpired,
  isSessionGateActive,
} from '@/lib/backgroundSignOut'
import { isSessionGateOverlayVisible } from '@/lib/backgroundPrivacyShield'
import { markAutoSignOut } from '@/lib/autoSignOut'
import { runExpiredBackgroundCleanup } from '@/lib/backgroundSessionCleanup'
import { signedOutRedirectTarget } from '@/lib/authNavigation'
import { HideAmountsProvider } from '@/lib/HideAmountsProvider'
import { takeOrphanMemberNotice } from '@/lib/pinAuth'
import { supabase } from '@/lib/supabase'
import DemoUnavailable from '@/features/demo/DemoUnavailable'
import { DEMO_PATH, IS_DEMO, useDemoStartError } from '@/lib/demoMode'

function shouldShowSessionGate(
  status: ReturnType<typeof useAuth>['status'],
  memberLoading: boolean,
): boolean {
  if (status === 'loading') return true
  if (status === 'signedIn' && memberLoading) return true
  // The background lock guards real balances; a demo has none (demoMode.ts).
  if (IS_DEMO) return false
  if (status === 'signedIn') {
    return (
      isAppBackgroundExpired() ||
      isSessionGateActive() ||
      isSessionGateOverlayVisible()
    )
  }
  return false
}

export default function RequireAuth({ children }: { children: ReactNode }) {
  const auth = useAuth()
  const location = useLocation()
  useSessionValidityProbe()
  useMemberRemovalWatch()

  const showGate = shouldShowSessionGate(
    auth.status,
    auth.status === 'signedIn' ? auth.memberLoading : false,
  )

  const demoStartError = useDemoStartError()

  useEffect(() => {
    if (IS_DEMO) return
    if (auth.status !== 'signedIn') return
    if (!isAppBackgroundExpired()) return
    runExpiredBackgroundCleanup()
    markAutoSignOut()
    void supabase.auth.signOut({ scope: 'local' })
  }, [auth.status])

  if (showGate) {
    return <SessionGateShell />
  }

  if (auth.status === 'signedOut' && IS_DEMO) {
    return <Navigate to={DEMO_PATH} replace />
  }

  if (auth.status === 'signedOut') {
    const { to, state } = signedOutRedirectTarget(
      location.pathname,
      takeOrphanMemberNotice(),
    )
    return <Navigate to={to} replace state={state} />
  }

  if (
    auth.status === 'signedIn' &&
    !auth.memberLoading &&
    !auth.member
  ) {
    if (auth.memberError) {
      return <MemberLoadError />
    }
    if (IS_DEMO) {
      return demoStartError ? <DemoUnavailable message={demoStartError} /> : <SessionGateShell />
    }
    return <OrphanMemberNotice />
  }

  if (auth.isPasswordRecovery) {
    return <Navigate to="/login/reset" replace />
  }

  const memberId =
    auth.status === 'signedIn' ? (auth.member?.id ?? null) : null

  return (
    <HideAmountsProvider key={memberId ?? 'none'} memberId={memberId}>
      {children}
    </HideAmountsProvider>
  )
}
