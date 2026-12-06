import { BrandLogo } from '@/components/BrandLogo'
import { APP_NAME, DEMO_TRY_AGAIN } from '@/lib/brand'
import { restartDemo } from '@/lib/demoMode'

/** The demo could not start (busy, throttled, offline). One way forward. */
export default function DemoUnavailable({ message }: { message: string }) {
  return (
    <div className="flex min-h-svh flex-col items-center overflow-y-auto bg-black px-4 pt-[max(2rem,env(safe-area-inset-top,0px))] sm:justify-center sm:py-12">
      <div className="w-full max-w-sm text-center">
        <BrandLogo className="mx-auto mb-3" />
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-300">{APP_NAME}</h1>
        <p role="alert" className="mt-8 text-sm text-zinc-300">
          {message}
        </p>
        <button
          type="button"
          onClick={restartDemo}
          className="mt-5 rounded-xl bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-zinc-100 ring-1 ring-inset ring-white/10 transition hover:bg-white/[0.1]"
        >
          {DEMO_TRY_AGAIN}
        </button>
      </div>
    </div>
  )
}
