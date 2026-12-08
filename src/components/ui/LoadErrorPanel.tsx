import { COMPACT_DANGER_BUTTON } from '@/components/ui/buttonStyles'
type LoadErrorPanelProps = {
  title: string
  message: string
  onRetry?: () => void
  className?: string
}

export function LoadErrorPanel({
  title,
  message,
  onRetry,
  className = '',
}: LoadErrorPanelProps) {
  return (
    <div
      className={
        'rounded-2xl bg-red-500/10 p-4 text-sm text-red-300 ring-1 ring-red-500/30 ' +
        className
      }
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-1">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className={'mt-3 ' + COMPACT_DANGER_BUTTON}
        >
          Try again
        </button>
      ) : null}
    </div>
  )
}
