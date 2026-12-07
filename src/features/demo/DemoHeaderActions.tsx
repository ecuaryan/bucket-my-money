import { useState } from 'react'
import { ConfirmSheet } from '@/components/ui/ConfirmSheet'
import RefreshIcon from '@/components/ui/RefreshIcon'
import {
  DEMO_RESET_CONFIRM_BODY,
  DEMO_RESET_CONFIRM_TITLE,
  DEMO_RESET_LABEL,
  DEMO_RESETTING_LABEL,
  DEMO_SIGN_UP_LABEL,
} from '@/lib/brand'
import { endDemoHousehold } from '@/lib/demo'
import { leaveDemoTo, restartDemo } from '@/lib/demoMode'

/**
 * The demo's header controls, in place of Sign out: start over (a fresh
 * household, confirmed) and Sign up (leaves the demo for real sign-up).
 */
export default function DemoHeaderActions() {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onStartOver() {
    setBusy(true)
    setError(null)
    try {
      await endDemoHousehold()
    } catch (err) {
      setBusy(false)
      setError(err instanceof Error ? err.message : String(err))
      return
    }
    // The anonymous user is gone server-side. Drop the stored session and reload
    // in the same tick, without signOut: its auth event would send the app to
    // /demo, which signs in again just before the reload cuts that request off
    // (and the server answers 403 for the deleted user anyway).
    restartDemo()
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={DEMO_RESET_LABEL}
        title={DEMO_RESET_LABEL}
        className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.04] text-zinc-300 ring-1 ring-inset ring-white/10 transition hover:bg-white/[0.08] hover:text-zinc-100"
      >
        <RefreshIcon className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={() => leaveDemoTo('/signup')}
        className="h-10 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-black transition hover:bg-emerald-400"
      >
        {DEMO_SIGN_UP_LABEL}
      </button>
      <ConfirmSheet
        open={confirming}
        title={DEMO_RESET_CONFIRM_TITLE}
        body={DEMO_RESET_CONFIRM_BODY}
        confirmLabel={DEMO_RESET_LABEL}
        busyLabel={DEMO_RESETTING_LABEL}
        busy={busy}
        error={error}
        tone="caution"
        onConfirm={() => void onStartOver()}
        onClose={() => {
          setConfirming(false)
          setError(null)
        }}
      />
    </div>
  )
}
