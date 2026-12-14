import { memo, useEffect } from 'react'
import type { ResourceListItem } from '@shared/types/resource'
import { formatCpuCores } from '@shared/quantity'
import { formatBytes } from '../../format'
import { podMetricsKey, podMetricsNamespace, usePodTableMetrics } from '../../queries/usePodTableMetrics'
import { podUsageScope, publishPodUsage, usePodUsage } from '../../stores/podUsageStore'
import { podMetricTotals } from '../../utils/podMetricBasis'
import { UsageRequestCell } from './UsageRequestCell'

interface LivePodUsageCellProps {
  scope: string
  item: ResourceListItem
  metric: 'cpu' | 'memory'
  clusterId: string
  isActive: boolean
}

/** A pod's CPU or memory cell that re-renders only when that pod's usage changes. */
export const LivePodUsageCell = memo(function LivePodUsageCell({
  scope,
  item,
  metric,
  clusterId,
  isActive
}: LivePodUsageCellProps): React.JSX.Element {
  const usage = usePodUsage(scope, podMetricsKey(item.namespace, item.name))
  const format = metric === 'cpu' ? formatCpuCores : formatBytes
  return (
    <UsageRequestCell
      usage={usage?.[metric]}
      {...podMetricTotals(item.columns, metric)}
      formatUsage={format}
      formatRequest={format}
      clusterId={clusterId}
      namespace={item.namespace}
      podName={item.name}
      metric={metric}
      isActive={isActive}
    />
  )
})

/**
 * Polls pod metrics for a table and publishes them to the per-pod store. Rendered as its own
 * leaf so a metrics update re-renders this (empty) component, not the table around it.
 */
export function PodUsagePublisher({
  clusterId,
  namespace,
  isActive
}: {
  clusterId: string | null
  namespace: string
  isActive: boolean
}): null {
  const usage = usePodTableMetrics(clusterId, namespace, isActive)
  const scope = podUsageScope(clusterId, podMetricsNamespace(namespace))
  useEffect(() => {
    publishPodUsage(scope, usage)
  }, [scope, usage])
  return null
}
