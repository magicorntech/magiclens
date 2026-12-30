import type { ClusterMetricsSummary, NodeMetricEntry } from '@shared/types/metrics'
import type { ResourceListItem, ResourceListResponse } from '@shared/types/resource'
import { formatCores, nodeResourcePercent } from '../../format'
import { TOP_CONSUMERS_LIMIT, isHot } from './nodeThresholds'

/*
 * Pure data shaping for the Nodes page. Nothing here returns a sentence: labels and units are
 * translated where they are drawn, so every locale gets the same numbers under its own words.
 */

export interface NodePodStats {
  podCount: number
  restartCount: number
}

export type NodeInsightId = 'highestCpu' | 'highestMemory' | 'newest' | 'oldest' | 'notReady' | 'restarts'

export interface NodeInsight {
  id: NodeInsightId
  /** The node the insight is about; absent when there is nothing to report. */
  node?: string
  /** Formatted quantity for the usage insights (cores, GiB). */
  amount?: string
  /** How many: nodes that are not ready, or restarts on `node`. */
  count?: number
  /** Names behind `count` for the not-ready insight. */
  names?: string[]
  tone: 'default' | 'success' | 'warning' | 'danger'
  /** Node to open when the insight is clicked. */
  targetNode?: string
}

export interface TopConsumerEntry {
  name: string
  /** Formatted quantity for CPU and memory; pod and restart lists carry `amount` instead. */
  value: string
  percent?: number
  /** Raw count for lists without a capacity (pods, restarts); bars scale to the list's largest. */
  amount?: number
  /** Node to open on click (same as name for node metrics). */
  targetNode?: string
}

export type HealthTone = 'success' | 'warning' | 'danger'

/**
 * What a widget can draw for a value that comes from a query. `unavailable` covers a failed
 * query and one that is switched off (cluster not connected): no number either way.
 */
export type LoadState = 'loading' | 'unavailable' | 'ready'

export function aggregatePodStatsByNode(pods: ResourceListItem[]): Map<string, NodePodStats> {
  const map = new Map<string, NodePodStats>()
  for (const pod of pods) {
    const node = pod.columns.node
    if (!node || node === '-') continue
    const existing = map.get(node) ?? { podCount: 0, restartCount: 0 }
    existing.podCount += 1
    existing.restartCount += parseInt(pod.columns.restarts ?? '0', 10) || 0
    map.set(node, existing)
  }
  return map
}

/** Not-ready nodes or failed pods degrade the cluster; pending pods alone are a warning. */
export function clusterHealthTone(
  data: Pick<ClusterMetricsSummary, 'notReadyNodes' | 'failedPods' | 'pendingPods'>
): HealthTone {
  if (data.notReadyNodes > 0 || data.failedPods > 0) return 'danger'
  if (data.pendingPods > 0) return 'warning'
  return 'success'
}

export type SummaryState =
  | { status: 'ready'; summary: ClusterMetricsSummary }
  | { status: 'loading' }
  /** The query is switched off: the cluster is not connected. */
  | { status: 'idle' }
  | { status: 'error'; message: string }

/**
 * The cluster summary as a widget can draw it. The IPC handler answers `{ error }` instead of
 * throwing for most failures, so a settled query can still hold no summary; and a query that is
 * switched off never loads. Neither may leave a skeleton on screen forever.
 */
export function resolveSummary(query: {
  data?: ClusterMetricsSummary | { error: string }
  isLoading: boolean
  isError: boolean
  error?: unknown
}): SummaryState {
  const { data } = query
  if (data && !('error' in data)) return { status: 'ready', summary: data }
  if (data) return { status: 'error', message: data.error }
  if (query.isError) return { status: 'error', message: query.error instanceof Error ? query.error.message : String(query.error ?? '') }
  if (query.isLoading) return { status: 'loading' }
  return { status: 'idle' }
}

/** Items of a resource list, or why there are none to count yet. A failed list is not "0". */
export function resolveList(query: {
  data?: ResourceListResponse
  isLoading: boolean
}): { state: LoadState; items: ResourceListItem[] } {
  const { data } = query
  if (data && !('error' in data)) return { state: 'ready', items: data.items }
  if (!data && query.isLoading) return { state: 'loading', items: [] }
  return { state: 'unavailable', items: [] }
}

/** Pods the Workloads widget counts as problems. */
export function problemPods(pods: ResourceListItem[]): ResourceListItem[] {
  return pods.filter((p) => /crash|error|fail|pending|unknown/i.test(p.statusText))
}

export function topCpuNodes(nodes: NodeMetricEntry[], limit = TOP_CONSUMERS_LIMIT): TopConsumerEntry[] {
  return [...nodes]
    .filter((n) => n.cpuUsageCores !== undefined)
    .sort((a, b) => (b.cpuUsageCores ?? 0) - (a.cpuUsageCores ?? 0))
    .slice(0, limit)
    .map((n) => ({
      name: n.name,
      value: formatCores(n.cpuUsageCores ?? 0),
      percent: nodeResourcePercent(n.cpuUsageCores, n.cpuAllocatableCores, n.cpuCapacityCores),
      targetNode: n.name
    }))
}

export function topMemoryNodes(nodes: NodeMetricEntry[], limit = TOP_CONSUMERS_LIMIT): TopConsumerEntry[] {
  return [...nodes]
    .filter((n) => n.memoryUsageBytes !== undefined)
    .sort((a, b) => (b.memoryUsageBytes ?? 0) - (a.memoryUsageBytes ?? 0))
    .slice(0, limit)
    .map((n) => ({
      name: n.name,
      value: formatGiB(n.memoryUsageBytes ?? 0),
      percent: nodeResourcePercent(n.memoryUsageBytes, n.memoryAllocatableBytes, n.memoryCapacityBytes),
      targetNode: n.name
    }))
}

export function topPodNodes(podStats: Map<string, NodePodStats>, limit = TOP_CONSUMERS_LIMIT): TopConsumerEntry[] {
  return [...podStats.entries()]
    .sort((a, b) => b[1].podCount - a[1].podCount || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, stats]) => ({ name, value: String(stats.podCount), amount: stats.podCount, targetNode: name }))
}

export function topRestartNodes(podStats: Map<string, NodePodStats>, limit = TOP_CONSUMERS_LIMIT): TopConsumerEntry[] {
  return [...podStats.entries()]
    .filter(([, s]) => s.restartCount > 0)
    .sort((a, b) => b[1].restartCount - a[1].restartCount || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, stats]) => ({ name, value: String(stats.restartCount), amount: stats.restartCount, targetNode: name }))
}

/**
 * The short facts in Quick insights. `podStats` is undefined while the pod list is loading or
 * failed: the restart insight is left out then, since "no restarts" would be a guess.
 */
export function buildQuickInsights(
  nodes: ResourceListItem[],
  nodeMetrics: NodeMetricEntry[],
  podStats: Map<string, NodePodStats> | undefined
): NodeInsight[] {
  const insights: NodeInsight[] = []

  const topCpu = topCpuNodes(nodeMetrics, 1)[0]
  if (topCpu) {
    insights.push({
      id: 'highestCpu',
      node: topCpu.name,
      amount: topCpu.value,
      tone: isHot(topCpu.percent) ? 'warning' : 'default',
      targetNode: topCpu.name
    })
  }

  const topMemory = topMemoryNodes(nodeMetrics, 1)[0]
  if (topMemory) {
    insights.push({
      id: 'highestMemory',
      node: topMemory.name,
      amount: topMemory.value,
      tone: isHot(topMemory.percent) ? 'warning' : 'default',
      targetNode: topMemory.name
    })
  }

  const dated = nodes
    .map((node) => ({ node, created: node.ageTimestamp ? new Date(node.ageTimestamp).getTime() : NaN }))
    .filter((entry) => Number.isFinite(entry.created))
  if (dated.length > 0) {
    // `ageTimestamp` is the creation time: the latest one is the newest node.
    const newest = dated.reduce((a, b) => (b.created > a.created ? b : a)).node
    const oldest = dated.reduce((a, b) => (b.created < a.created ? b : a)).node
    insights.push({ id: 'newest', node: newest.name, tone: 'default', targetNode: newest.name })
    insights.push({ id: 'oldest', node: oldest.name, tone: 'default', targetNode: oldest.name })
  }

  if (nodes.length > 0) {
    const notReady = nodes.filter((n) => n.statusText !== 'Ready')
    insights.push({
      id: 'notReady',
      count: notReady.length,
      names: notReady.map((n) => n.name),
      tone: notReady.length > 0 ? 'danger' : 'success',
      targetNode: notReady[0]?.name
    })
  }

  if (podStats) {
    const top = topRestartNodes(podStats, 1)[0]
    insights.push({
      id: 'restarts',
      node: top?.name,
      count: top?.amount ?? 0,
      tone: top ? 'warning' : 'success',
      targetNode: top?.targetNode
    })
  }

  return insights
}

/**
 * New height for a keyboard-driven splitter, or null when the key is not one it handles.
 * Arrows move one step, Page keys four, Home and End go to the limits.
 */
export function heightForKey(
  key: string,
  current: number,
  limits: { min: number; max: number; step: number }
): number | null {
  const clamp = (value: number): number => Math.min(limits.max, Math.max(limits.min, value))
  switch (key) {
    case 'ArrowUp':
      return clamp(current - limits.step)
    case 'ArrowDown':
      return clamp(current + limits.step)
    case 'PageUp':
      return clamp(current - limits.step * 4)
    case 'PageDown':
      return clamp(current + limits.step * 4)
    case 'Home':
      return limits.min
    case 'End':
      return limits.max
    default:
      return null
  }
}

function formatGiB(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(1)} GiB`
}
