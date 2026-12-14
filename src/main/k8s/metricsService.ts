import type { ClusterMetricsSummary, NodeMetricEntry, NodeMetricsResponse } from '@shared/types/metrics'
import type { PrometheusQueryData } from '@shared/types/prometheus'
import type { ClusterClients } from './clusterManager'
import { parseCpuQuantity, parseMemoryQuantity } from './quantity'
import { ensurePrometheusDiscovered, prometheusQuery } from './prometheusService'

function isNodeReady(node: { status?: { conditions?: { type?: string; status?: string }[] } }): boolean {
  return node.status?.conditions?.find((c) => c.type === 'Ready')?.status === 'True'
}

function scalarFromVector(data?: PrometheusQueryData): number | undefined {
  if (!data || data.resultType !== 'vector' || data.result.length === 0) return undefined
  const sample = data.result[0]?.value
  if (!sample) return undefined
  const n = Number.parseFloat(sample[1])
  return Number.isFinite(n) ? n : undefined
}

function mapFromVector(data: PrometheusQueryData | undefined, labelKey: string): Map<string, number> {
  const map = new Map<string, number>()
  if (!data || data.resultType !== 'vector') return map
  for (const series of data.result) {
    const key = series.metric[labelKey]
    const sample = series.value
    if (!key || !sample) continue
    const n = Number.parseFloat(sample[1])
    if (Number.isFinite(n)) map.set(key, n)
  }
  return map
}

/** Instant cluster usage via cAdvisor/kubelet metrics scraped by Prometheus. */
async function clusterUsageFromPrometheus(
  clusterId: string
): Promise<{ cpuUsageCores?: number; memoryUsageBytes?: number } | null> {
  const status = await ensurePrometheusDiscovered(clusterId)
  if (!status.available) return null

  const [cpuRes, memRes] = await Promise.all([
    prometheusQuery({
      clusterId,
      query: 'sum(rate(container_cpu_usage_seconds_total{container!="",container!="POD"}[2m]))'
    }),
    prometheusQuery({
      clusterId,
      query: 'sum(container_memory_working_set_bytes{container!="",container!="POD"})'
    })
  ])

  const cpuUsageCores = scalarFromVector(cpuRes.data)
  const memoryUsageBytes = scalarFromVector(memRes.data)
  if (cpuUsageCores === undefined && memoryUsageBytes === undefined) return null
  return { cpuUsageCores, memoryUsageBytes }
}

/** Per-node instant usage via Prometheus. */
async function nodeUsageFromPrometheus(clusterId: string): Promise<Map<string, { cpu: number; memory: number }> | null> {
  const status = await ensurePrometheusDiscovered(clusterId)
  if (!status.available) return null

  const [cpuRes, memRes] = await Promise.all([
    prometheusQuery({
      clusterId,
      query: 'sum by (node) (rate(container_cpu_usage_seconds_total{container!="",container!="POD"}[2m]))'
    }),
    prometheusQuery({
      clusterId,
      query: 'sum by (node) (container_memory_working_set_bytes{container!="",container!="POD"})'
    })
  ])

  const cpuByNode = mapFromVector(cpuRes.data, 'node')
  const memByNode = mapFromVector(memRes.data, 'node')
  if (cpuByNode.size === 0 && memByNode.size === 0) return null

  const names = new Set([...cpuByNode.keys(), ...memByNode.keys()])
  const usage = new Map<string, { cpu: number; memory: number }>()
  for (const name of names) {
    usage.set(name, {
      cpu: cpuByNode.get(name) ?? 0,
      memory: memByNode.get(name) ?? 0
    })
  }
  return usage
}

/** Fullest real filesystem (0–100) per node — same node-exporter series as the node detail charts. */
async function nodeDiskFromPrometheus(clusterId: string): Promise<Map<string, number> | null> {
  const status = await ensurePrometheusDiscovered(clusterId)
  if (!status.available) return null
  const fs = 'fstype!~"tmpfs|overlay|squashfs|nsfs|aufs|iso9660"'
  const ratio = `100 * (1 - node_filesystem_avail_bytes{${fs}} / node_filesystem_size_bytes{${fs}})`
  const joined = await prometheusQuery({
    clusterId,
    query: `max by (nodename) ((${ratio}) * on(instance) group_left(nodename) node_uname_info)`
  })
  let map = mapFromVector(joined.data, 'nodename')
  if (map.size === 0) {
    const fallback = await prometheusQuery({
      clusterId,
      query: `max by (node) (${ratio})`
    })
    map = mapFromVector(fallback.data, 'node')
  }
  return map.size > 0 ? map : null
}

interface PodPhaseCounts {
  runningPods: number
  pendingPods: number
  failedPods: number
}

/** Pod phase counts change slowly; a full cluster-wide pod list on every summary poll does not. */
const POD_PHASE_TTL_MS = 30_000
const podPhaseCache = new Map<string, { at: number; counts: PodPhaseCounts; kc: unknown }>()

async function podPhaseCounts(clients: ClusterClients, clusterId: string): Promise<PodPhaseCounts> {
  const cached = podPhaseCache.get(clusterId)
  // A reconnect builds a new KubeConfig — never serve counts from a previous session.
  if (cached && cached.kc === clients.kc && Date.now() - cached.at < POD_PHASE_TTL_MS) return cached.counts
  // resourceVersion=0 is served from the API server's watch cache instead of etcd.
  const podsRes = await clients.core.listPodForAllNamespaces({ resourceVersion: '0' })
  const counts: PodPhaseCounts = { runningPods: 0, pendingPods: 0, failedPods: 0 }
  for (const pod of podsRes.items) {
    const phase = pod.status?.phase
    if (phase === 'Running') counts.runningPods++
    else if (phase === 'Pending') counts.pendingPods++
    else if (phase === 'Failed') counts.failedPods++
  }
  podPhaseCache.set(clusterId, { at: Date.now(), counts, kc: clients.kc })
  return counts
}

export async function getClusterMetricsSummary(
  clients: ClusterClients,
  clusterId: string
): Promise<ClusterMetricsSummary> {
  const [nodesRes, podCounts] = await Promise.all([clients.core.listNode(), podPhaseCounts(clients, clusterId)])

  let cpuUsageCores: number | undefined
  let memoryUsageBytes: number | undefined
  let metricsAvailable = true
  try {
    const nodeMetrics = await clients.metrics.getNodeMetrics()
    cpuUsageCores = nodeMetrics.items.reduce((sum, item) => sum + parseCpuQuantity(item.usage.cpu), 0)
    memoryUsageBytes = nodeMetrics.items.reduce((sum, item) => sum + parseMemoryQuantity(item.usage.memory), 0)
  } catch {
    metricsAvailable = false
  }

  if (!metricsAvailable || cpuUsageCores === undefined || memoryUsageBytes === undefined) {
    const fromProm = await clusterUsageFromPrometheus(clusterId)
    if (fromProm) {
      cpuUsageCores = fromProm.cpuUsageCores ?? cpuUsageCores
      memoryUsageBytes = fromProm.memoryUsageBytes ?? memoryUsageBytes
      metricsAvailable = true
    }
  }

  let cpuCapacityCores = 0
  let memoryCapacityBytes = 0
  let cpuAllocatableCores = 0
  let memoryAllocatableBytes = 0
  let readyNodes = 0
  let podCapacity = 0

  for (const node of nodesRes.items) {
    cpuCapacityCores += parseCpuQuantity(node.status?.capacity?.cpu)
    memoryCapacityBytes += parseMemoryQuantity(node.status?.capacity?.memory)
    cpuAllocatableCores += parseCpuQuantity(node.status?.allocatable?.cpu)
    memoryAllocatableBytes += parseMemoryQuantity(node.status?.allocatable?.memory)
    podCapacity += parseInt(node.status?.capacity?.pods ?? '0', 10) || 0
    if (isNodeReady(node)) readyNodes++
  }

  const { runningPods, pendingPods, failedPods } = podCounts

  return {
    metricsAvailable,
    totalNodes: nodesRes.items.length,
    readyNodes,
    notReadyNodes: nodesRes.items.length - readyNodes,
    cpuCapacityCores,
    memoryCapacityBytes,
    cpuAllocatableCores,
    memoryAllocatableBytes,
    cpuUsageCores,
    memoryUsageBytes,
    podCapacity,
    runningPods,
    pendingPods,
    failedPods
  }
}

export async function getNodeMetricsTable(
  clients: ClusterClients,
  clusterId: string
): Promise<NodeMetricsResponse> {
  const [nodesRes, diskByNode] = await Promise.all([
    clients.core.listNode(),
    nodeDiskFromPrometheus(clusterId)
  ])

  let usageByName = new Map<string, { cpu: number; memory: number }>()
  let metricsAvailable = true
  try {
    const nodeMetrics = await clients.metrics.getNodeMetrics()
    usageByName = new Map(
      nodeMetrics.items.map((item) => [
        item.metadata.name,
        { cpu: parseCpuQuantity(item.usage.cpu), memory: parseMemoryQuantity(item.usage.memory) }
      ])
    )
  } catch {
    metricsAvailable = false
  }

  if (!metricsAvailable || usageByName.size === 0) {
    const fromProm = await nodeUsageFromPrometheus(clusterId)
    if (fromProm && fromProm.size > 0) {
      usageByName = fromProm
      metricsAvailable = true
    }
  }

  const nodes: NodeMetricEntry[] = nodesRes.items.map((node) => {
    const name = node.metadata?.name ?? ''
    const usage = usageByName.get(name)
    return {
      name,
      cpuCapacityCores: parseCpuQuantity(node.status?.capacity?.cpu),
      memoryCapacityBytes: parseMemoryQuantity(node.status?.capacity?.memory),
      cpuAllocatableCores: parseCpuQuantity(node.status?.allocatable?.cpu),
      memoryAllocatableBytes: parseMemoryQuantity(node.status?.allocatable?.memory),
      cpuUsageCores: usage?.cpu,
      memoryUsageBytes: usage?.memory,
      diskUsagePercent: (() => {
        const pct = diskByNode?.get(name)
        return pct === undefined ? undefined : Math.max(0, Math.min(100, pct))
      })()
    }
  })

  return { metricsAvailable, nodes }
}

/** Instant pod container usage via Prometheus (fallback when metrics-server is down). */
export async function podUsageFromPrometheus(
  clusterId: string,
  namespace: string,
  podName: string
): Promise<{ containers: { name: string; cpuUsageCores: number; memoryUsageBytes: number }[] } | null> {
  const status = await ensurePrometheusDiscovered(clusterId)
  if (!status.available) return null

  const ns = namespace.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const pod = podName.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const base = `{namespace="${ns}",pod="${pod}",container!="",container!="POD"}`

  const [cpuRes, memRes] = await Promise.all([
    prometheusQuery({
      clusterId,
      query: `sum by (container) (rate(container_cpu_usage_seconds_total${base}[2m]))`
    }),
    prometheusQuery({
      clusterId,
      query: `sum by (container) (container_memory_working_set_bytes${base})`
    })
  ])

  const cpuByContainer = mapFromVector(cpuRes.data, 'container')
  const memByContainer = mapFromVector(memRes.data, 'container')
  if (cpuByContainer.size === 0 && memByContainer.size === 0) return null

  const names = new Set([...cpuByContainer.keys(), ...memByContainer.keys()])
  const containers = [...names].map((name) => ({
    name,
    cpuUsageCores: cpuByContainer.get(name) ?? 0,
    memoryUsageBytes: memByContainer.get(name) ?? 0
  }))
  return { containers }
}

/** Instant per-pod usage via Prometheus, for one namespace or the whole cluster ('ALL'). */
export async function namespacePodUsageFromPrometheus(
  clusterId: string,
  namespace: string
): Promise<{ podName: string; namespace: string; cpuUsageCores: number; memoryUsageBytes: number }[] | null> {
  const status = await ensurePrometheusDiscovered(clusterId)
  if (!status.available) return null

  const ns = namespace.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const nsMatcher = namespace === 'ALL' ? '' : `namespace="${ns}",`
  const base = `{${nsMatcher}container!="",container!="POD"}`

  const [cpuRes, memRes] = await Promise.all([
    prometheusQuery({
      clusterId,
      query: `sum by (namespace, pod) (rate(container_cpu_usage_seconds_total${base}[2m]))`
    }),
    prometheusQuery({
      clusterId,
      query: `sum by (namespace, pod) (container_memory_working_set_bytes${base})`
    })
  ])

  const acc = new Map<
    string,
    { podName: string; namespace: string; cpuUsageCores: number; memoryUsageBytes: number }
  >()
  const ingest = (
    data: PrometheusQueryData | undefined,
    field: 'cpuUsageCores' | 'memoryUsageBytes'
  ): void => {
    if (!data || data.resultType !== 'vector') return
    for (const series of data.result) {
      const podName = series.metric.pod
      const podNs = series.metric.namespace ?? (namespace === 'ALL' ? '' : namespace)
      const sample = series.value
      if (!podName || !sample) continue
      const n = Number.parseFloat(sample[1])
      if (!Number.isFinite(n)) continue
      const key = `${podNs}/${podName}`
      const entry = acc.get(key) ?? { podName, namespace: podNs, cpuUsageCores: 0, memoryUsageBytes: 0 }
      entry[field] = n
      acc.set(key, entry)
    }
  }
  ingest(cpuRes.data, 'cpuUsageCores')
  ingest(memRes.data, 'memoryUsageBytes')

  if (acc.size === 0) return null
  return [...acc.values()]
}
