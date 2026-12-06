import { useCallback, useState, type ReactNode } from 'react'
import { TapHint } from '@/components/ui/TapHint'
import { DEMO_NOT_AVAILABLE } from '@/lib/brand'
import { IS_DEMO } from '@/lib/demoMode'

/**
 * For controls a demo can't use (they need an Edge Function, which refuses
 * anonymous callers): `blocked(el)` shows "Not in the demo" on the tapped
 * control and returns true in a demo; outside one it returns false and the
 * tap goes ahead. Render `hint` once in the component.
 */
export function useDemoTapHint(): { blocked: (el: HTMLElement) => boolean; hint: ReactNode } {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const blocked = useCallback((el: HTMLElement) => {
    if (!IS_DEMO) return false
    setAnchor(el)
    return true
  }, [])
  const hint = anchor ? (
    <TapHint anchor={anchor} text={DEMO_NOT_AVAILABLE} onDone={() => setAnchor(null)} />
  ) : null
  return { blocked, hint }
}
