// Whether the "How this adds up" section shows under the Unbucketed hero.
// Per person, per device (like Hide amounts). Off by default, except in the demo,
// where visitors check the math (`defaultOn`); storage holds only a change from
// the default.

const PREFIX = 'bucketmymoney_hero_math:'
const CHANGE_EVENT = 'bucketmymoney:hero-math-pref'

function key(memberId: string): string {
  return `${PREFIX}${memberId}`
}

export function readHeroMath(memberId: string | null, defaultOn = false): boolean {
  if (!memberId) return defaultOn
  try {
    const stored = localStorage.getItem(key(memberId))
    return stored === null ? defaultOn : stored === '1'
  } catch {
    return defaultOn
  }
}

export function writeHeroMath(memberId: string, show: boolean, defaultOn = false): void {
  try {
    if (show === defaultOn) localStorage.removeItem(key(memberId))
    else localStorage.setItem(key(memberId), show ? '1' : '0')
  } catch {
    // private mode: the switch still works for this page load
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/** Calls `onChange` when the preference changes in this tab or another one. */
export function subscribeHeroMath(onChange: () => void): () => void {
  function onStorage(e: StorageEvent) {
    if (e.key === null || e.key.startsWith(PREFIX)) onChange()
  }
  window.addEventListener(CHANGE_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}
