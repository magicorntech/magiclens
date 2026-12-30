import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { NodeMetricEntry } from '@shared/types/metrics'
import type { PrometheusQueryData } from '@shared/types/prometheus'
import type { ResourceListItem } from '@shared/types/resource'
import { useLiveRefetchInterval } from '../../../stores/useLiveRefetchInterval'
import { matchNodeName } from '../nodeNameMatch'

const FILESYSTEM_FILTER = 'fstype!~"tmpfs|overlay|squashfs|nsfs|aufs|iso9660"'

/** Same node-exporter series the node detail disk charts use, fullest mount per node. */
const NODE_DISK_QUERIES = [
  `max by (nodename) ((100 * (1 - node_filesystem_avail_bytes{${FILESYSTEM_FILTER}} / node_filesystem_size_bytes{${FILESYSTEM_FILTER}})) * on(instance) group_left(nodename) node_uname_info)`,
  `max by (node) (100 * (1 - node_filesystem_avail_bytes{${FILESYSTEM_FILTER}} / node_filesystem_size_bytes{${FILESYSTEM_FILTER}}))`
]

/** Busy share of each node's CPU and memory over time, keyed by node name via node_uname_info. */
const HISTORY_QUERIES = {
  cpu: [
    'max by (nodename) (100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m]))) * on(instance) group_left(nodename) node_uname_info)',
    '100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])))'
  ],
  memory: [
    'max by (nodename) (100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) * on(instance) group_left(nodename) node_uname_info)',
    '100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)'
  ]
} as const

export type HistoryRange = '1h' | '6h' | '24h'
const RANGE: Record<HistoryRange, { seconds: number; step: string }> = {
  '1h': { seconds: 3600, step: '60s' },
  '6h': { seconds: 6 * 3600, step: '300s' },
  '24h': { seconds: 24 * 3600, step: '900s' }
}

export interface HistorySeries {
  name: string
  points: Array<[number, number]>
}

export interface NodeUsage {
  name: string
  ready: boolean
  roles: string
  cpu?: number
  memory?: number
  disk?: number
  cpuUsed?: number
  cpuCap: number
  memUsed?: number
  memCap: number
  /** Pods scheduled on the node; undefined while the pod list is loading or could not be read. */
  pods?: number
}

function seriesName(metric: Record<string, string>): string | undefined {
  return metric.nodename || metric.node || metric.instance
}

export function toHistory(data: PrometheusQueryData | undefined): HistorySeries[] {
  const out: HistorySeries[] = []
  for (const series of data?.result ?? []) {
    const name = seriesName(series.metric)
    if (!name || !series.values?.length) continue
    const points: Array<[number, number]> = []
    for (const [ts, raw] of series.values) {
      const value = Number.parseFloat(raw)
      if (Number.isFinite(value)) points.push([ts * 1000, Math.round(Math.max(0, Math.min(100, value)) * 10) / 10])
    }
    if (points.length) out.push({ name, points })
  }
  return out
}

export function diskPercentByNode(data: PrometheusQueryData | undefined): Map<string, number> {
  const map = new Map<string, number>()
  for (const series of data?.result ?? []) {
    const name = seriesName(series.metric)
    const raw = series.value?.[1]
    if (!name || raw == null) continue
    const value = Number.parseFloat(raw)
    if (!Number.isFinite(value)) continue
    const pct = Math.max(0, Math.min(100, value))
    const prev = map.get(name)
    if (prev === undefined || pct > prev) map.set(name, pct)
  }
  return map
}

/** True when both are maps with the same node → percent entries. */
export function samePercentMap(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!(a instanceof Map) || !(b instanceof Map) || a.size !== b.size) return false
  for (const [key, value] of a) if (b.get(key) !== value) return false
  return true
}

/** Prometheus nodename must be this Kubernetes node, not another scraped VM. */
function percentForNode(nodeName: string, fromProm: Map<string, number> | undefined): number | undefined {
  if (!fromProm || fromProm.size === 0) return undefined
  const direct = fromProm.get(nodeName)
  if (direct !== undefined) return direct
  for (const [key, value] of fromProm) if (matchNodeName(key, [nodeName]) === nodeName) return value
  return undefined
}

export function percent(used: number | undefined, total: number): number | undefined {
  if (used === undefined || !Number.isFinite(used) || total <= 0) return undefined
  return Math.round((used / total) * 1000) / 10
}

export function shortNodeName(name: string): string {
  // Nodes named by IP (10.170.40.138) keep the whole address: the first label alone would be
  // "10" for every node, collapsing the legend and tooltip into one name.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) return name
  const head = name.split('.')[0]
  return head.length <= 18 ? head : `…${head.slice(-16)}`
}

export function peakOf(row: Pick<NodeUsage, 'cpu' | 'memory' | 'disk'>): number {
  return Math.max(row.cpu ?? 0, row.memory ?? 0, row.disk ?? 0)
}

/** Every node with its live CPU/memory share, fullest disk (node-exporter) and pod count. */
export function useNodeUsage(
  clusterId: string,
  isActive: boolean,
  nodes: ResourceListItem[],
  metrics: NodeMetricEntry[],
  /** Undefined while the pod list is loading or failed: pod counts are then unknown, not 0. */
  podCounts: Map<string, { podCount: number }> | undefined
): { rows: NodeUsage[]; hasMetrics: boolean } {
  const refetchInterval = useLiveRefetchInterval(isActive)
  const enabled = Boolean(clusterId) && isActive
  const diskQuery = useQuery({
    queryKey: ['nodes-disk-fullness', clusterId],
    enabled,
    refetchInterval,
    // React Query's structural sharing only covers plain objects and arrays, so a Map came back
    // as a new object on every poll and re-rendered every widget that reads node usage.
    structuralSharing: (previous, next) => (samePercentMap(previous, next) ? previous : next),
    queryFn: async () => {
      for (const query of NODE_DISK_QUERIES) {
        const res = await window.api.prometheus.query({ clusterId, query })
        const map = diskPercentByNode(res.data)
        if (map.size > 0) return map
      }
      return new Map<string, number>()
    }
  })

  return useMemo(() => {
    const byName = new Map(metrics.map((m) => [m.name, m]))
    const disk = diskQuery.data
    const rows = nodes.map((node) => {
      const m = byName.get(node.name)
      const cpuCap = m?.cpuAllocatableCores ?? 0
      const memCap = m?.memoryAllocatableBytes ?? 0
      const diskValue = percentForNode(node.name, disk) ?? m?.diskUsagePercent
      return {
        name: node.name,
        ready: node.statusText === 'Ready',
        roles: node.columns.roles || '',
        cpu: percent(m?.cpuUsageCores, cpuCap),
        memory: percent(m?.memoryUsageBytes, memCap),
        disk: diskValue == null ? undefined : Math.round(diskValue * 10) / 10,
        cpuUsed: m?.cpuUsageCores,
        cpuCap,
        memUsed: m?.memoryUsageBytes,
        memCap,
        pods: podCounts ? (podCounts.get(node.name)?.podCount ?? 0) : undefined
      }
    })
    return { rows, hasMetrics: rows.some((r) => r.cpu != null || r.memory != null || r.disk != null) }
  }, [nodes, metrics, diskQuery.data, podCounts])
}

export interface UsageHistoryData {
  /** Prometheus answered; false means there is no data source to ask. */
  available: boolean
  cpu: HistorySeries[]
  memory: HistorySeries[]
}

/**
 * `loading`: first load. `error`: the query failed and nothing is cached. `unavailable`: no
 * Prometheus. `empty`: Prometheus answered, but with no node series for this range.
 */
export type UsageHistoryStatus = 'loading' | 'error' | 'unavailable' | 'empty' | 'ready'

export interface UsageHistory {
  status: UsageHistoryStatus
  /** The lines on screen belong to the previous range; the chosen one is still loading. */
  updating: boolean
  cpu: HistorySeries[]
  memory: HistorySeries[]
  error?: string
  retry: () => void
}

export function usageHistoryKey(clusterId: string, range: HistoryRange): readonly [string, string, HistoryRange] {
  return ['nodes-usage-history', clusterId, range]
}

/**
 * What to draw while a new history query loads. Only another range of the same cluster may stand
 * in: after a cluster switch the previous result is a different fleet, and showing it under the
 * new cluster's name, even for a moment, is wrong data.
 */
export function historyPlaceholder<T>(
  previous: T | undefined,
  previousKey: readonly unknown[] | undefined,
  clusterId: string
): T | undefined {
  return previousKey?.[0] === 'nodes-usage-history' && previousKey[1] === clusterId ? previous : undefined
}

export function usageHistoryStatus(query: {
  data?: UsageHistoryData
  isError: boolean
}): UsageHistoryStatus {
  const { data } = query
  if (!data) return query.isError ? 'error' : 'loading'
  if (!data.available) return 'unavailable'
  return data.cpu.length || data.memory.length ? 'ready' : 'empty'
}

/** CPU and memory busy share per node over the chosen range, from Prometheus node-exporter. */
export function useUsageHistory(clusterId: string, isActive: boolean, range: HistoryRange): UsageHistory {
  const enabled = Boolean(clusterId) && isActive
  const query = useQuery({
    queryKey: usageHistoryKey(clusterId, range),
    enabled,
    refetchInterval: enabled ? 60_000 : false,
    placeholderData: (previous: UsageHistoryData | undefined, previousQuery) =>
      historyPlaceholder(previous, previousQuery?.queryKey, clusterId),
    queryFn: async (): Promise<UsageHistoryData> => {
      const end = Math.floor(Date.now() / 1000)
      const { seconds, step } = RANGE[range]
      const run = async (queries: readonly string[]): Promise<{ available: boolean; series: HistorySeries[] }> => {
        let available = false
        for (const q of queries) {
          const res = await window.api.prometheus.queryRange({ clusterId, query: q, start: end - seconds, end, step })
          available ||= res.available
          const series = toHistory(res.data)
          if (series.length) return { available: true, series }
          if (!res.available) break
        }
        return { available, series: [] }
      }
      const [cpu, memory] = await Promise.all([run(HISTORY_QUERIES.cpu), run(HISTORY_QUERIES.memory)])
      return { available: cpu.available || memory.available, cpu: cpu.series, memory: memory.series }
    }
  })
  const { data, isError, error, isPlaceholderData, refetch } = query
  return useMemo(
    () => ({
      status: usageHistoryStatus({ data, isError }),
      updating: isPlaceholderData,
      cpu: data?.cpu ?? [],
      memory: data?.memory ?? [],
      error: error instanceof Error ? error.message : undefined,
      retry: () => void refetch()
    }),
    [data, isError, error, isPlaceholderData, refetch]
  )
}
