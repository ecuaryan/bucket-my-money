import { clearAutoSignOut } from '@/lib/autoSignOut'
import { clearBackgroundPrivacyState } from '@/lib/backgroundSessionCleanup'
import { clearAllBucketsPageCaches } from '@/lib/bucketsPageCache'
import { clearAllHistoryPageCaches } from '@/lib/historyPageCache'
import { clearAllKidsPageCaches } from '@/lib/kidsPageCache'
import { clearPlanUndoHistories } from '@/lib/planUndo'
import { clearSupabaseApiCache } from '@/lib/serviceWorkerCache'

/** Everything a signed-in session leaves on this device besides the session itself. */
export function clearSignedInState(): void {
  clearAutoSignOut()
  clearBackgroundPrivacyState()
  clearAllBucketsPageCaches()
  clearAllHistoryPageCaches()
  clearAllKidsPageCaches()
  clearPlanUndoHistories()
  clearSupabaseApiCache()
}
