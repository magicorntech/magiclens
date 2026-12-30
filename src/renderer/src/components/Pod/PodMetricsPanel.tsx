import { useEffect, useMemo, useState } from 'react'
import { Alert } from 'antd'
import { Cpu, MemoryStick } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import type { PodContainerMetric } from '@shared/types/pod'
import { DEFAULT_METRICS_TIME_RANGE, HISTORICAL_METRICS_WARNING, type MetricsTimeRange } from '@shared/metricsTimeRange'
import { usePodMetrics } from '../../queries/usePodMetrics'
import { usePodMetricsRange } from '../../queries/useMetricsRange'
import { isPodDetailData } from '@shared/types/pod'
import { usePodDetail } from '../../queries/usePodDetail'
import {
  metricBasis,
  parseCpuQuantity,
  parseMemoryQuantity,
  podResourceTotals,
  type MetricBasis,
  type PodSpecLike
} from '@shared/quantity'
import { formatBytes, formatCores } from '../../format'
import { usePodMetricsHistoryStore } from '../../stores/podMetricsHistoryStore'
import { seriesToChartPoints } from '../../utils/metricsChart'
import { LoadingState } from '../ResourceTable/EmptyErrorStates'
import { ResizableTable } from '../../utils/ResizableTable'
import { MetricsTimeRangeSelect } from '../Metrics/MetricsTimeRangeSelect'
import { ExtendedMetricsCharts } from '../Metrics/ExtendedMetricsCharts'
import { PodMetricsChart } from './PodMetricsChart'
import { ResourceUsageCard } from '../ui/ResourceUsageCard'
import './podMetrics.css'

const quantity = (raw: string | undefined, parse: (v: string) => number): number | null =>
  raw == null || raw === '' ? null : parse(raw)

interface PodMetricsPanelProps {
  clusterId: string
  namespace: string
  podName: string
  podUid: string
  ageTimestamp: string | null
  isActive: boolean
}

export function PodMetricsPanel({
  clusterId,
  namespace,
  podName,
  podUid,
  ageTimestamp,
  isActive
}: PodMetricsPanelProps): React.JSX.Element {
  const { t } = useTranslation()
  const [timeRange, setTimeRange] = useState<MetricsTimeRange>(DEFAULT_METRICS_TIME_RANGE)
  const { data: metrics, isLoading: metricsLoading, dataUpdatedAt } = usePodMetrics(
    clusterId,
    namespace,
    podName,
    isActive
  )
  const { data: rangeData, isLoading: rangeLoading } = usePodMetricsRange(
    clusterId,
    namespace,
    podName,
    timeRange,
    isActive
  )
  const { data: detail, isLoading: detailLoading } = usePodDetail(clusterId, namespace, podName, isActive)

  const historyKey = `${clusterId}:${podUid}`
  const addSample = usePodMetricsHistoryStore((s) => s.addSample)
  const history = usePodMetricsHistoryStore((s) => s.historyByPod.get(historyKey))

  useEffect(() => {
    if (!metrics?.metricsAvailable || !dataUpdatedAt) return
    const containers: Record<string, { cpuUsageCores: number; memoryUsageBytes: number }> = {}
    for (const c of metrics.containers) {
      containers[c.name] = { cpuUsageCores: c.cpuUsageCores, memoryUsageBytes: c.memoryUsageBytes }
    }
    addSample(historyKey, {
      t: dataUpdatedAt,
      totalCpuUsageCores: metrics.totalCpuUsageCores,
      totalMemoryUsageBytes: metrics.totalMemoryUsageBytes,
      containers
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataUpdatedAt])

  const containerNames = useMemo(() => metrics?.containers.map((c) => c.name) ?? [], [metrics])

  const historicalCpu = useMemo(() => seriesToChartPoints(rangeData?.cpu), [rangeData?.cpu])
  const historicalMemory = useMemo(() => seriesToChartPoints(rangeData?.memory), [rangeData?.memory])

  const sessionCpuPoints = useMemo(
    () =>
      (history ?? []).map((s) => ({
        t: s.t,
        values: Object.fromEntries(containerNames.map((name) => [name, s.containers[name]?.cpuUsageCores ?? 0]))
      })),
    [history, containerNames]
  )
  const sessionMemoryPoints = useMemo(
    () =>
      (history ?? []).map((s) => ({
        t: s.t,
        values: Object.fromEntries(containerNames.map((name) => [name, s.containers[name]?.memoryUsageBytes ?? 0]))
      })),
    [history, containerNames]
  )

  const useHistorical = rangeData?.historicalAvailable === true
  const cpuChart = useHistorical ? historicalCpu : { points: sessionCpuPoints, seriesNames: containerNames }
  const memoryChart = useHistorical ? historicalMemory : { points: sessionMemoryPoints, seriesNames: containerNames }

  // Per-container request and limit (unset = null), and pod totals that are null unless every
  // container sets them: a partial sum against total usage produced readings like "1534%".
  const resources = useMemo(() => {
    const byName = new Map<string, { cpu: { request: number | null; limit: number | null }; memory: { request: number | null; limit: number | null } }>()
    if (!isPodDetailData(detail)) return { byName, totals: podResourceTotals(null) }
    for (const c of detail.containers) {
      const cpuLimit = quantity(c.limits?.cpu, parseCpuQuantity)
      const memLimit = quantity(c.limits?.memory, parseMemoryQuantity)
      byName.set(c.name, {
        // Kubernetes defaults an unset request to the limit.
        cpu: { request: quantity(c.requests?.cpu, parseCpuQuantity) ?? cpuLimit, limit: cpuLimit },
        memory: { request: quantity(c.requests?.memory, parseMemoryQuantity) ?? memLimit, limit: memLimit }
      })
    }
    const spec: PodSpecLike = {
      containers: detail.containers.map((c) => ({
        resources: {
          requests: c.requests as Record<string, string | undefined> | undefined,
          limits: c.limits as Record<string, string | undefined> | undefined
        }
      }))
    }
    return { byName, totals: podResourceTotals(spec) }
  }, [detail])

  const basisText = (basis: MetricBasis, format: (v: number) => string): string =>
    basis.kind === 'none' || basis.basis == null || basis.percent == null
      ? ''
      : t(basis.kind === 'limit' ? 'podDetail.metrics.ofLimit' : 'podDetail.metrics.ofRequest', {
          percent: Math.round(basis.percent),
          basis: format(basis.basis)
        })

  if (metricsLoading || detailLoading || rangeLoading) return <LoadingState />

  if (!metrics?.metricsAvailable && !useHistorical) {
    return (
      <Alert
        type="info"
        showIcon
        message={t('podDetail.metrics.unavailableTitle')}
        description={t('podDetail.metrics.unavailableBody')}
      />
    )
  }

  const cpuBasis = metrics
    ? metricBasis(metrics.totalCpuUsageCores, { request: resources.totals.cpuRequest, limit: resources.totals.cpuLimit })
    : null
  const memBasis = metrics
    ? metricBasis(metrics.totalMemoryUsageBytes, { request: resources.totals.memoryRequest, limit: resources.totals.memoryLimit })
    : null

  const usageCell = (usage: number, basis: MetricBasis, format: (v: number) => string): React.JSX.Element => (
    <span className="ml-pod-metrics-cell">
      <strong>{format(usage)}</strong>
      {basis.kind !== 'none' ? <span>{basisText(basis, format)}</span> : null}
    </span>
  )

  const columns: ColumnsType<PodContainerMetric> = [
    {
      title: t('podDetail.metrics.container'),
      dataIndex: 'name',
      key: 'name',
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (name: string) => <span className="ml-pod-metrics-cell__name">{name}</span>
    },
    {
      title: t('podDetail.metrics.cpu'),
      key: 'cpu',
      sorter: (a, b) => a.cpuUsageCores - b.cpuUsageCores,
      render: (_, c) => usageCell(c.cpuUsageCores, metricBasis(c.cpuUsageCores, resources.byName.get(c.name)?.cpu ?? { request: null, limit: null }), formatCores)
    },
    {
      title: t('podDetail.metrics.memory'),
      key: 'memory',
      sorter: (a, b) => a.memoryUsageBytes - b.memoryUsageBytes,
      render: (_, c) =>
        usageCell(c.memoryUsageBytes, metricBasis(c.memoryUsageBytes, resources.byName.get(c.name)?.memory ?? { request: null, limit: null }), formatBytes)
    }
  ]

  const firstSampleAt = history?.[0]?.t
  const recordingSincePodStart = firstSampleAt && ageTimestamp && firstSampleAt - new Date(ageTimestamp).getTime() < 5000
  const hasInstant = metrics?.metricsAvailable === true

  const summaryCard = (
    icon: typeof Cpu,
    label: string,
    usage: number,
    basis: MetricBasis,
    format: (v: number) => string,
    metric: 'cpu' | 'memory'
  ): React.JSX.Element => (
    <ResourceUsageCard
      icon={icon}
      metric={metric}
      label={label}
      percent={basis.percent ?? undefined}
      usage={format(usage)}
      capacity=""
      valueText={format(usage)}
      tone={basis.kind === 'limit' ? 'auto' : 'neutral'}
      foot={basis.kind === 'none' ? t('podDetail.metrics.noBasis') : basisText(basis, format)}
    />
  )

  return (
    <div className="ml-pod-metrics">
      <MetricsTimeRangeSelect value={timeRange} onChange={setTimeRange} />

      {!useHistorical && <Alert type="warning" showIcon message={HISTORICAL_METRICS_WARNING} />}
      {rangeData?.error ? (
        <Alert type="error" showIcon message={t('podDetail.metrics.prometheusFailed')} description={rangeData.error} />
      ) : null}

      {hasInstant && cpuBasis && memBasis ? (
        <>
          <div className="ml-pod-metrics__summary">
            {summaryCard(Cpu, t('podDetail.metrics.cpu'), metrics.totalCpuUsageCores, cpuBasis, formatCores, 'cpu')}
            {summaryCard(MemoryStick, t('podDetail.metrics.memory'), metrics.totalMemoryUsageBytes, memBasis, formatBytes, 'memory')}
          </div>

          <ResizableTable

            sortScope={clusterId}
            tableKey="pod-metrics-containers"
            rowKey="name"
            columns={columns}
            dataSource={metrics.containers}
            pagination={false}
            size="small"
          />
        </>
      ) : null}

      <div className="ml-pod-metrics__charts">
        <PodMetricsChart
          title={t('podDetail.metrics.cpuOverTime')}
          points={cpuChart.points}
          seriesNames={cpuChart.seriesNames.length > 0 ? cpuChart.seriesNames : containerNames}
          formatValue={formatCores}
          minInterval={0.001}
        />
        <PodMetricsChart
          title={t('podDetail.metrics.memoryOverTime')}
          points={memoryChart.points}
          seriesNames={memoryChart.seriesNames.length > 0 ? memoryChart.seriesNames : containerNames}
          formatValue={formatBytes}
        />
        {!useHistorical && firstSampleAt && (
          <p className="ml-pod-metrics__note">
            {recordingSincePodStart
              ? t('podDetail.metrics.recordingFull', { time: dayjs(firstSampleAt).format('HH:mm:ss') })
              : t('podDetail.metrics.recordingSince', { time: dayjs(firstSampleAt).format('HH:mm:ss') })}
          </p>
        )}
        <ExtendedMetricsCharts rangeData={rangeData} showPodVolumes />
      </div>

      {isPodDetailData(detail) && (
        <dl className="ml-pod-metrics__facts">
          <div>
            <dt>{t('podDetail.metrics.node')}</dt>
            <dd>{detail.nodeName || '—'}</dd>
          </div>
          <div>
            <dt>{t('podDetail.metrics.podIp')}</dt>
            <dd>{detail.podIP || '—'}</dd>
          </div>
          <div>
            <dt>{t('podDetail.metrics.qos')}</dt>
            <dd>{detail.qosClass || '—'}</dd>
          </div>
        </dl>
      )}
    </div>
  )
}
