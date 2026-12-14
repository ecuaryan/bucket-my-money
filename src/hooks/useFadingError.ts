import { useCallback, useState } from 'react'

/**
 * An error above a field that clears on the next keystroke, as the app's
 * errors do, but keeps its room until the next try: `fade()` hides it
 * (`faded`, render it `invisible`) so the field below never jumps up under
 * the typing. `setError` (a new try's result, or null) shows or drops it.
 */
export function useFadingError() {
  const [error, setErrorState] = useState<string | null>(null)
  const [faded, setFaded] = useState(false)
  const setError = useCallback((next: string | null) => {
    setErrorState(next)
    setFaded(false)
  }, [])
  const fade = useCallback(() => setFaded(true), [])
  return { error, faded, setError, fade }
}
