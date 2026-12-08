import { GIVE_LOADING_ARIA_LABEL } from '@/lib/brand'
import { HERO_RADIUS } from '@/components/ui/heroTone'

/** One form field: label, then a control the height of the real input. */
function FieldSkeleton({ labelWidth }: { labelWidth: string }) {
  return (
    <div>
      <div className="flex h-5 items-center">
        <div className={`h-3.5 rounded bg-zinc-800 ${labelWidth}`} />
      </div>
      <div className="mt-1 h-[42px] rounded-xl bg-zinc-800/60" />
    </div>
  )
}

/** Placeholder layout while Give loads (header, balance card, give form). */
export default function GivePageSkeleton() {
  return (
    <div
      role="status"
      className="mx-auto max-w-md animate-pulse space-y-6"
      aria-busy="true"
      aria-label={GIVE_LOADING_ARIA_LABEL}
    >
      <div className="flex h-7 items-center">
        <div className="h-6 w-16 rounded bg-zinc-800" />
      </div>
      <div
        className={`${HERO_RADIUS} bg-zinc-900 px-4 pt-3.5 pb-4 ring-1 ring-zinc-800`}
      >
        <div className="flex h-4 items-center">
          <div className="h-3 w-24 rounded bg-zinc-800" />
        </div>
        <div className="mt-1 flex h-[37px] items-center">
          <div className="h-8 w-28 rounded bg-zinc-800" />
        </div>
        <div className="mt-3 border-t border-zinc-800 pt-3">
          <div className="flex h-4 items-center justify-between">
            <div className="h-3 w-24 rounded bg-zinc-800/80" />
            <div className="h-3 w-10 rounded bg-zinc-800/80" />
          </div>
        </div>
      </div>
      <div className="space-y-4 rounded-2xl bg-zinc-900 p-5 ring-1 ring-zinc-800">
        <FieldSkeleton labelWidth="w-6" />
        <div>
          <FieldSkeleton labelWidth="w-14" />
          <div className="mt-1.5 flex h-4 items-center">
            <div className="h-3 w-40 rounded bg-zinc-800/80" />
          </div>
        </div>
        <FieldSkeleton labelWidth="w-24" />
        <div className="h-10 rounded-xl bg-zinc-800" />
      </div>
    </div>
  )
}
