import type { ClusterIdRequest } from './cluster'
import type { MetricsTimeRange } from '../metricsTimeRange'

export interface MetricsSeriesPoint {
  timestamp: number
  value: number
}

export interface MetricsSeries {
  name: string
  points: MetricsSeriesPoint[]
}

/** What a node's usage series measures: the node itself, or only the pods running on it. */
export type NodeUsageScope = 'node' | 'pods'

export interface MetricsRangeResponse {
  historicalAvailable: boolean
  prometheusAvailable: boolean
  warning?: string
  error?: string
  cpu?: MetricsSeries[]
  memory?: MetricsSeries[]
  /** Node ranges only: what `cpu` and `memory` measure. Absent when the series is empty. */
  nodeUsageScope?: { cpu?: NodeUsageScope; memory?: NodeUsageScope }
  networkReceive?: MetricsSeries[]
  networkTransmit?: MetricsSeries[]
  /** Container filesystem usage (writable layer) — bytes. */
  diskUsage?: MetricsSeries[]
  /** Node disk/filesystem used bytes per mountpoint (node-exporter). */
  filesystemUsageBytes?: MetricsSeries[]
  /** Node disk/filesystem size bytes per mountpoint. */
  filesystemSizeBytes?: MetricsSeries[]
  /** Node disk fullness 0–100 per mountpoint. */
  filesystemPercent?: MetricsSeries[]
  /** PVC / volume used bytes (kubelet volume stats). */
  volumeUsageBytes?: MetricsSeries[]
  /** PVC / volume capacity bytes. */
  volumeCapacityBytes?: MetricsSeries[]
  /** PVC / volume fullness 0–100. */
  volumePercent?: MetricsSeries[]
  restartCount?: MetricsSeries[]
  replicaCount?: MetricsSeries[]
  pressureEvents?: MetricsPressureEvent[]
}

export interface MetricsPressureEvent {
  timestamp: number
  condition: string
  value: number
}

export interface ClusterMetricsRangeRequest extends ClusterIdRequest {
  range: MetricsTimeRange
}

export interface HpaMetricsRangeRequest extends ClusterIdRequest {
  namespace: string
  hpaName: string
  range: MetricsTimeRange
}

export interface DeploymentMetricsRangeRequest extends ClusterIdRequest {
  namespace: string
  deploymentName: string
  range: MetricsTimeRange
}

export interface NodePressureRequest extends ClusterIdRequest {
  nodeName: string
  range: MetricsTimeRange
}

export interface NodeMetricsRangeRequest extends ClusterIdRequest {
  nodeName: string
  range: MetricsTimeRange
}

export interface PodMetricsRangeRequest extends ClusterIdRequest {
  namespace: string
  podName: string
  range: MetricsTimeRange
}

export interface PvcMetricsRangeRequest extends ClusterIdRequest {
  namespace: string
  pvcName: string
  range: MetricsTimeRange
}

export interface PvcUsageRequest extends ClusterIdRequest {
  namespace: string | 'ALL'
}

export interface PvcUsageEntry {
  namespace: string
  name: string
  usedBytes?: number
  capacityBytes?: number
  availableBytes?: number
  percent?: number
}

export interface PvcUsageResponse {
  metricsAvailable: boolean
  items: PvcUsageEntry[]
}

export interface ClusterMetricsSummary {
  metricsAvailable: boolean
  totalNodes: number
  readyNodes: number
  notReadyNodes: number
  cpuCapacityCores: number
  memoryCapacityBytes: number
  cpuAllocatableCores: number
  memoryAllocatableBytes: number
  cpuUsageCores?: number
  memoryUsageBytes?: number
  podCapacity: number
  runningPods: number
  pendingPods: number
  failedPods: number
}

export interface NodeMetricEntry {
  name: string
  cpuCapacityCores: number
  memoryCapacityBytes: number
  cpuAllocatableCores: number
  memoryAllocatableBytes: number
  cpuUsageCores?: number
  memoryUsageBytes?: number
  /** Root filesystem fullness, 0–100, when node-exporter reports it. */
  diskUsagePercent?: number
}

export interface NodeMetricsResponse {
  metricsAvailable: boolean
  nodes: NodeMetricEntry[]
}
