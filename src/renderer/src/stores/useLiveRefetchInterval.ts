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

/** How soon a list that came back with an error is fetched again. */
export const LIST_ERROR_RETRY_MS = 5_000

/**
 * Refetch interval for a resource list. A failed fetch resolves to `{ error }` rather than
 * throwing, so React Query never retries it; and while the live watch is connected nothing
 * polls either. One failure (a network blip after sleep, a VPN reconnect) would then stay on
 * screen until a restart. Keep retrying the visible list until it loads again, but only when
 * polling is allowed at all (active tab, focused window, live refresh not paused).
 */
export function resourceListRefetchInterval(
  data: unknown,
  base: number | false,
  canRetry: boolean
): number | false {
  if (data && typeof data === 'object' && 'error' in data) return canRetry ? LIST_ERROR_RETRY_MS : false
  const items = (data as { items?: unknown[] } | undefined)?.items
  return scaleFallbackPollInterval(base, items?.length ?? 0)
}
