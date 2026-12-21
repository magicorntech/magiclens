import { Alert } from 'antd'
import { useTranslation } from 'react-i18next'
import { Box, Cpu, MemoryStick } from 'lucide-react'
import type { ClusterMetricsSummary } from '@shared/types/metrics'
import { formatBytes, formatCores, percentOf } from '../../format'
import { ResourceUsageCard } from '../ui/ResourceUsageCard'
import { MotionDiv, slideUp } from '../ui/Motion'

interface NodesResourceGridProps {
  clusterId: string
  data: ClusterMetricsSummary
  isActive: boolean
}

/**
 * Cluster CPU, memory and pod-slot usage. History lives in the "over time" charts right
 * below, so these cards no longer open a hover chart on top of them.
 */
export function NodesResourceGrid({ data }: NodesResourceGridProps): React.JSX.Element {
  const { t } = useTranslation()
  const cpuPercent = percentOf(data.cpuUsageCores, data.cpuAllocatableCores)
  const memoryPercent = percentOf(data.memoryUsageBytes, data.memoryAllocatableBytes)
  const totalPods = data.runningPods + data.pendingPods + data.failedPods
  const podsPercent = percentOf(totalPods, data.podCapacity)

  return (
    <MotionDiv className="ml-nodes-resource-grid-wrap" {...slideUp}>
      {!data.metricsAvailable && (
        <Alert
          type="warning"
          showIcon
          className="ml-nodes-dashboard-alert"
          message={t('clusterOverview.metricsUnavailable')}
        />
      )}
      <div className="ml-nodes-resource-grid">
        <ResourceUsageCard
          icon={Cpu}
          metric="cpu"
          label={t('nodesOverview.usage.cpu')}
          percent={cpuPercent}
          usage={data.cpuUsageCores !== undefined ? formatCores(data.cpuUsageCores) : '—'}
          capacity={formatCores(data.cpuAllocatableCores)}
          unavailable={data.cpuUsageCores === undefined}
        />
        <ResourceUsageCard
          icon={MemoryStick}
          metric="memory"
          label={t('nodesOverview.usage.memory')}
          percent={memoryPercent}
          usage={data.memoryUsageBytes !== undefined ? formatBytes(data.memoryUsageBytes) : '—'}
          capacity={formatBytes(data.memoryAllocatableBytes)}
          unavailable={data.memoryUsageBytes === undefined}
        />
        <ResourceUsageCard
          icon={Box}
          metric="pods"
          label={t('nodesOverview.usage.pods')}
          percent={podsPercent}
          usage={String(totalPods)}
          capacity={String(data.podCapacity)}
        />
      </div>
    </MotionDiv>
  )
}
