import { useState } from 'react'
import { ConfirmSheet } from '@/components/ui/ConfirmSheet'
import DataIcon from '@/components/ui/DataIcon'
import { FieldLabel } from '@/components/ui/FieldLabel'
import { FIELD } from '@/components/ui/fieldStyles'
import { useAuth } from '@/lib/auth'
import { clearLocalAuthSession } from '@/lib/authStorage'
import {
  DELETE_HOUSEHOLD_BUSY,
  DELETE_HOUSEHOLD_CONFIRM,
  DELETE_HOUSEHOLD_CONFIRM_BODY,
  DELETE_HOUSEHOLD_CONFIRM_TITLE,
  DELETE_HOUSEHOLD_LABEL,
  DELETE_HOUSEHOLD_TYPE_LABEL,
  DELETE_HOUSEHOLD_TYPE_WORD,
  LEAVE_HOUSEHOLD_BUSY,
  LEAVE_HOUSEHOLD_CONFIRM,
  LEAVE_HOUSEHOLD_CONFIRM_BODY,
  LEAVE_HOUSEHOLD_CONFIRM_TITLE,
  LEAVE_HOUSEHOLD_LABEL,
  REAUTH_BODY,
  REAUTH_CONFIRM,
  REAUTH_TITLE,
  YOUR_DATA_DOWNLOAD,
  YOUR_DATA_DOWNLOAD_FAILED,
  YOUR_DATA_DOWNLOADING,
  YOUR_DATA_TITLE,
} from '@/lib/brand'
import { IS_DEMO } from '@/lib/demoMode'
import {
  deleteHousehold,
  downloadHouseholdData,
  forgetHouseholdOnDevice,
  forgetMemberOnDevice,
  leaveHousehold,
  signedInRecently,
  typedConfirmMatches,
} from '@/lib/householdData'
import { takeOrphanMemberNotice } from '@/lib/pinAuth'
import { clearSignedInState } from '@/lib/signedInState'
import { toast } from '@/lib/toast'

type SheetState = 'confirm' | 'reauth' | null

/** Postgrest errors are plain objects with a message, not always Error instances. */
function errorMessage(err: unknown): string {
  const message = (err as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : String(err)
}

/**
 * Settings → Your data. Adults download what they can see; the account owner
 * deletes the household, anyone else leaves it. Kids see nothing here.
 */
export default function YourDataSettingsCard() {
  const auth = useAuth()
  const [downloading, setDownloading] = useState(false)
  const [sheet, setSheet] = useState<SheetState>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [typed, setTyped] = useState('')

  if (auth.status !== 'signedIn' || !auth.member) return null
  const { member, session } = auth
  if (member.role !== 'admin' && member.role !== 'member') return null
  const isOwner = member.is_account_owner
  // Deleting the whole household needs the word typed; leaving (rejoinable) doesn't.
  const typedOk = !isOwner || typedConfirmMatches(typed, DELETE_HOUSEHOLD_TYPE_WORD)

  async function onDownload() {
    setDownloading(true)
    try {
      await downloadHouseholdData()
    } catch (err) {
      console.error('export_household_data failed', err)
      toast.error(YOUR_DATA_DOWNLOAD_FAILED)
    } finally {
      setDownloading(false)
    }
  }

  function openDelete() {
    setError(null)
    setTyped('')
    setSheet(signedInRecently(session.access_token, Date.now()) ? 'confirm' : 'reauth')
  }

  async function onConfirmDelete() {
    if (!typedOk) return
    setBusy(true)
    setError(null)
    try {
      const outcome = isOwner ? await deleteHousehold() : await leaveHousehold()
      if (outcome === 'reauth') {
        setBusy(false)
        setSheet('reauth')
        return
      }
    } catch (err) {
      setBusy(false)
      setError(errorMessage(err))
      return
    }
    // The login is gone server-side. Clear this device and reload in the same
    // tick, without signOut: its auth event and the member-removal watch would
    // race the reload (and could leave a "removed from your household" notice).
    if (isOwner) forgetHouseholdOnDevice()
    else forgetMemberOnDevice(member.id)
    clearSignedInState()
    clearLocalAuthSession()
    takeOrphanMemberNotice()
    window.location.replace('/')
  }

  async function onReauth() {
    setBusy(true)
    try {
      await auth.signOut()
    } catch (err) {
      setBusy(false)
      setError(errorMessage(err))
    }
  }

  function closeSheet() {
    setSheet(null)
    setError(null)
    setTyped('')
  }

  return (
    <section
      aria-label={YOUR_DATA_TITLE}
      className="rounded-2xl bg-zinc-900 p-4 ring-1 ring-zinc-800"
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-300">
        <DataIcon className="h-5 w-5 text-emerald-400" />
        {YOUR_DATA_TITLE}
      </h2>
      <button
        type="button"
        onClick={() => void onDownload()}
        disabled={downloading}
        className="mt-3 w-full rounded-lg bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-zinc-200 ring-1 ring-inset ring-white/10 transition hover:bg-white/[0.08] disabled:opacity-60"
      >
        {downloading ? YOUR_DATA_DOWNLOADING : YOUR_DATA_DOWNLOAD}
      </button>
      {/* A demo resets with Start over and has no login to delete. */}
      {IS_DEMO ? null : (
        <button
          type="button"
          onClick={openDelete}
          className="mt-2 w-full py-1 text-sm text-red-400 transition hover:text-red-300"
        >
          {isOwner ? DELETE_HOUSEHOLD_LABEL : LEAVE_HOUSEHOLD_LABEL}
        </button>
      )}

      <ConfirmSheet
        open={sheet === 'confirm'}
        title={isOwner ? DELETE_HOUSEHOLD_CONFIRM_TITLE : LEAVE_HOUSEHOLD_CONFIRM_TITLE}
        body={isOwner ? DELETE_HOUSEHOLD_CONFIRM_BODY : LEAVE_HOUSEHOLD_CONFIRM_BODY}
        confirmLabel={isOwner ? DELETE_HOUSEHOLD_CONFIRM : LEAVE_HOUSEHOLD_CONFIRM}
        busyLabel={isOwner ? DELETE_HOUSEHOLD_BUSY : LEAVE_HOUSEHOLD_BUSY}
        busy={busy}
        confirmDisabled={!typedOk}
        error={error}
        onConfirm={() => void onConfirmDelete()}
        onClose={closeSheet}
      >
        {isOwner ? (
          <label className="block">
            <FieldLabel>{DELETE_HOUSEHOLD_TYPE_LABEL}</FieldLabel>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              // Enter / "Done" only closes the keyboard; deleting takes a tap on Delete.
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault()
              }}
              disabled={busy}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="done"
              className={FIELD}
            />
          </label>
        ) : null}
      </ConfirmSheet>
      <ConfirmSheet
        open={sheet === 'reauth'}
        title={REAUTH_TITLE}
        body={REAUTH_BODY}
        confirmLabel={REAUTH_CONFIRM}
        busy={busy}
        error={error}
        tone="caution"
        onConfirm={() => void onReauth()}
        onClose={closeSheet}
      />
    </section>
  )
}
