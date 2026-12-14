import { useLiveRefreshStore } from './liveRefreshStore'
import { useIsWindowFocused } from './useIsWindowFocused'

export function useLiveRefetchInterval(isActiveTab: boolean): number | false {
  const interval = useLiveRefreshStore((s) => s.interval)
  const paused = useLiveRefreshStore((s) => s.paused)
  const windowFocused = useIsWindowFocused()

  return isActiveTab && windowFocused && !paused && interval !== 'manual' ? interval : false
}

/** Never re-list a resource faster than this while the live watch is down. */
export const FALLBACK_POLL_MIN_MS = 5_000
const FALLBACK_POLL_MANUAL_MS = 10_000

/**
 * Poll interval for resource lists when the live watch is unavailable (no `watch` RBAC, a proxy
 * that breaks streaming, retries exhausted, or reconnecting).
 *
 * This used to be capped at 1 s — even in manual mode. A full re-list of thousands of pods every
 * second (JSON parse on the main process, IPC copy, table re-render) is exactly the "MagicLens
 * freezes" pattern, and it hit precisely the users whose network already broke the watch.
 */
export function useWatchFallbackPollInterval(isActiveTab: boolean): number | false {
  const interval = useLiveRefreshStore((s) => s.interval)
  const paused = useLiveRefreshStore((s) => s.paused)
  const windowFocused = useIsWindowFocused()

  if (!isActiveTab || !windowFocused || paused) return false
  return interval === 'manual' ? FALLBACK_POLL_MANUAL_MS : Math.max(interval, FALLBACK_POLL_MIN_MS)
}

/** Large lists poll proportionally slower: the cost of one poll grows with the item count. */
export function scaleFallbackPollInterval(base: number | false, itemCount: number): number | false {
  if (base === false) return false
  if (itemCount > 5_000) return base * 4
  if (itemCount > 1_000) return base * 2
  return base
}
