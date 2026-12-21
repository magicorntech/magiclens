import type { ResourceKind } from '@shared/resourceKinds'
import type { ResourceListItem } from '@shared/types/resource'

export const WORKLOAD_KINDS = ['Deployments', 'StatefulSets', 'DaemonSets', 'ReplicaSets', 'Jobs', 'CronJobs'] as const
export type WorkloadKind = (typeof WORKLOAD_KINDS)[number]

export type WorkloadLists = Record<WorkloadKind | 'Pods', ResourceListItem[]>

export interface ProblemWorkload {
  kind: ResourceKind
  item: ResourceListItem
}

export function isUnhealthy(item: ResourceListItem): boolean {
  return /unavailable|failed|error|crash|backoff|progressing|unknown|pending/i.test(
    `${item.statusText} ${item.statusDetail ?? ''}`
  )
}

/** "3/5" → { ready: 3, desired: 5 }; anything else → undefined. */
export function parseReady(value: string | undefined): { ready: number; desired: number } | undefined {
  const m = /^(\d+)\/(\d+)$/.exec(value ?? '')
  if (!m) return undefined
  return { ready: Number(m[1]), desired: Number(m[2]) }
}

export type PodPhase = 'running' | 'pending' | 'succeeded' | 'failed' | 'other'

/** Pod list status text (phase or container reason) folded into five buckets. */
export function podPhase(statusText: string): PodPhase {
  const t = statusText.toLowerCase()
  if (/crash|error|fail|backoff|imagepull|errimage|invalid|oomkilled|evicted/.test(t)) return 'failed'
  if (t === 'running') return 'running'
  if (/succeeded|completed/.test(t)) return 'succeeded'
  if (/pending|creating|init|waiting|scheduling/.test(t)) return 'pending'
  return 'other'
}

export interface ReplicaGap {
  kind: WorkloadKind
  item: ResourceListItem
  ready: number
  desired: number
}

/** Controllers running fewer ready replicas than they want, worst gap first. */
export function replicaGaps(lists: WorkloadLists): { gaps: ReplicaGap[]; ready: number; desired: number } {
  const gaps: ReplicaGap[] = []
  let ready = 0
  let desired = 0
  for (const kind of ['Deployments', 'StatefulSets', 'DaemonSets'] as const) {
    for (const item of lists[kind]) {
      const r = parseReady(item.columns.ready)
      if (!r) continue
      ready += Math.min(r.ready, r.desired)
      desired += r.desired
      if (r.ready < r.desired) gaps.push({ kind, item, ready: r.ready, desired: r.desired })
    }
  }
  gaps.sort((a, b) => b.desired - b.ready - (a.desired - a.ready) || a.item.name.localeCompare(b.item.name))
  return { gaps, ready, desired }
}

export function restartsOf(item: ResourceListItem): number {
  const n = Number(item.columns.restarts ?? 0)
  return Number.isFinite(n) ? n : 0
}

export interface NamespaceRow {
  ns: string
  healthy: number
  unhealthy: number
}

export function workloadsByNamespace(lists: WorkloadLists, limit = 12): NamespaceRow[] {
  const map = new Map<string, NamespaceRow>()
  for (const kind of WORKLOAD_KINDS) {
    for (const item of lists[kind]) {
      const ns = item.namespace || '(cluster)'
      const row = map.get(ns) ?? { ns, healthy: 0, unhealthy: 0 }
      if (isUnhealthy(item)) row.unhealthy += 1
      else row.healthy += 1
      map.set(ns, row)
    }
  }
  return [...map.values()]
    .sort((a, b) => b.healthy + b.unhealthy - (a.healthy + a.unhealthy) || a.ns.localeCompare(b.ns))
    .slice(0, limit)
}
