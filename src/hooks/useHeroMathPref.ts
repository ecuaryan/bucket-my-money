import { useCallback, useSyncExternalStore } from 'react'
import {
  readHeroMath,
  subscribeHeroMath,
  writeHeroMath,
} from '@/lib/heroMathPref'
import { IS_DEMO } from '@/lib/demoMode'

/** [show, setShow] for the "How this adds up" section (see heroMathPref.ts). */
export function useHeroMathPref(
  memberId: string | null,
): [boolean, (show: boolean) => void] {
  const show = useSyncExternalStore(
    subscribeHeroMath,
    () => readHeroMath(memberId, IS_DEMO),
    () => IS_DEMO,
  )
  const setShow = useCallback(
    (next: boolean) => {
      if (memberId) writeHeroMath(memberId, next, IS_DEMO)
    },
    [memberId],
  )
  return [show, setShow]
}
