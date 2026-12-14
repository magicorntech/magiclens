import { useSyncExternalStore } from 'react'
import type { PodUsageMetric } from '../queries/usePodTableMetrics'

/**
 * Live pod CPU/memory, published once per metrics poll and read per table cell.
 *
 * The resource table used to receive the whole usage map as a prop of its column definitions,
 * so every metrics-server update (≈ every 15s) rebuilt all columns and re-rendered every row
 * of the table. Cells now subscribe to their own pod: an update re-renders only the cells whose
 * numbers actually changed.
 */
type Scope = string
type Listener = () => void

const usageByScope = new Map<Scope, Map<string, PodUsageMetric>>()
const keyListeners = new Map<string, Set<Listener>>()
const scopeListeners = new Map<Scope, Set<Listener>>()
const scopeVersion = new Map<Scope, number>()

export function podUsageScope(clusterId: string | null, namespace: string): Scope {
  return `${clusterId ?? ''}|${namespace}`
}

const listenerKey = (scope: Scope, podKey: string): string => `${scope}\u0000${podKey}`

function sameUsage(a: PodUsageMetric | undefined, b: PodUsageMetric | undefined): boolean {
  return a === b || (!!a && !!b && a.cpu === b.cpu && a.memory === b.memory)
}

export function publishPodUsage(scope: Scope, next: Map<string, PodUsageMetric>): void {
  const prev = usageByScope.get(scope) ?? new Map<string, PodUsageMetric>()
  const merged = new Map<string, PodUsageMetric>()
  const changed: string[] = []
  for (const [key, value] of next) {
    const old = prev.get(key)
    // Keep the old object when nothing changed so subscribed cells see a stable snapshot.
    if (old && sameUsage(old, value)) merged.set(key, old)
    else {
      merged.set(key, value)
      changed.push(key)
    }
  }
  for (const key of prev.keys()) if (!next.has(key)) changed.push(key)
  usageByScope.set(scope, merged)
  if (changed.length === 0) return

  scopeVersion.set(scope, (scopeVersion.get(scope) ?? 0) + 1)
  for (const key of changed) {
    const set = keyListeners.get(listenerKey(scope, key))
    if (set) for (const l of set) l()
  }
  const scoped = scopeListeners.get(scope)
  if (scoped) for (const l of scoped) l()
}

export function getPodUsage(scope: Scope, podKey: string): PodUsageMetric | undefined {
  return usageByScope.get(scope)?.get(podKey)
}

function subscribe(map: Map<string, Set<Listener>>, key: string, listener: Listener): () => void {
  let set = map.get(key)
  if (!set) {
    set = new Set()
    map.set(key, set)
  }
  set.add(listener)
  return () => {
    set!.delete(listener)
    if (set!.size === 0) map.delete(key)
  }
}

/** One pod's live usage; re-renders only when that pod's numbers change. */
export function usePodUsage(scope: Scope, podKey: string): PodUsageMetric | undefined {
  return useSyncExternalStore(
    (listener) => subscribe(keyListeners, listenerKey(scope, podKey), listener),
    () => getPodUsage(scope, podKey)
  )
}

/**
 * Bumps whenever any pod in the scope changes. Only subscribe while it matters (e.g. the table
 * is sorted by a usage column), otherwise pass `enabled: false` and the hook never re-renders.
 */
export function usePodUsageVersion(scope: Scope, enabled: boolean): number {
  return useSyncExternalStore(
    (listener) => (enabled ? subscribe(scopeListeners, scope, listener) : () => {}),
    () => (enabled ? (scopeVersion.get(scope) ?? 0) : 0)
  )
}
