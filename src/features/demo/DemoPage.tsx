import { useEffect, useRef } from 'react'
import { Navigate } from 'react-router-dom'
import SessionGateShell from '@/components/SessionGateShell'
import DemoUnavailable from '@/features/demo/DemoUnavailable'
import { useAuth } from '@/lib/auth'
import { signInForDemo } from '@/lib/demo'
import { DEMO_PATH, IS_DEMO, useDemoStartError } from '@/lib/demoMode'

/**
 * /demo: resume this browser's demo, or sign in anonymously to start one. The
 * auth provider builds the household (start_demo) once the session lands, and
 * RequireAuth shows the app as soon as it exists.
 */
export default function DemoPage() {
  const auth = useAuth()
  const startError = useDemoStartError()
  const started = useRef(false)

  useEffect(() => {
    // Reached by in-app navigation: reload so the demo client is created
    // (demoMode.ts decides once per page load).
    if (!IS_DEMO) {
      window.location.assign(DEMO_PATH)
      return
    }
    if (auth.status !== 'signedOut' || started.current) return
    started.current = true
    void signInForDemo()
  }, [auth.status])

  if (!IS_DEMO) return <SessionGateShell />
  if (startError) return <DemoUnavailable message={startError} />
  if (auth.status === 'signedIn') return <Navigate to="/" replace />
  return <SessionGateShell />
}
