import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Segmented } from 'antd'
import type { ClusterMetricsSummary, NodeMetricEntry } from '@shared/types/metrics'
import type { PrometheusQueryData } from '@shared/types/prometheus'
import type { ResourceListItem } from '@shared/types/resource'
import { useClusterStore } from '../../stores/clusterStore'
import { useLiveRefetchInterval } from '../../stores/useLiveRefetchInterval'
import { formatBytes, formatCores } from '../../format'
import { EChart } from '../ui/chart/EChart'
import type { ChartOption } from '../ui/chart/echarts'
import {
  categoryAxis,
  legendBase,
  timeAxis,
  tooltipBase,
  tooltipRow,
  tooltipTitle,
  useChartTheme,
  valueAxis,
  type ChartTheme
} from '../ui/chart/chartTheme'
import './nodesCharts.css'

interface NodesFleetChartsProps {
  clusterId: string
  isActive: boolean
  nodes: ResourceListItem[]
  metrics: NodeMetricEntry[]
  summary: ClusterMetricsSummary
}

/** At most this many nodes get their own line or bar group; the rest are summarised in the hint. */
const MAX_NODES = 8
const HOT = 85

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

type HistoryRange = '1h' | '6h' | '24h'
const RANGE: Record<HistoryRange, { seconds: number; step: string }> = {
  '1h': { seconds: 3600, step: '60s' },
  '6h': { seconds: 6 * 3600, step: '300s' },
  '24h': { seconds: 24 * 3600, step: '900s' }
}

interface HistorySeries {
  name: string
  points: Array<[number, number]>
}

function seriesName(metric: Record<string, string>): string | undefined {
  return metric.nodename || metric.node || metric.instance
}

function toHistory(data: PrometheusQueryData | undefined): HistorySeries[] {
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

function diskPercentByNode(data: PrometheusQueryData | undefined): Map<string, number> {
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

/** Prometheus nodename must be this Kubernetes node, not another scraped VM. */
function percentForNode(nodeName: string, fromProm: Map<string, number> | undefined): number | undefined {
  if (!fromProm || fromProm.size === 0) return undefined
  const direct = fromProm.get(nodeName)
  if (direct !== undefined) return direct
  const host = nodeName.split('.')[0]
  for (const [key, value] of fromProm) {
    const keyHost = key.split('.')[0]
    if (key === host || keyHost === nodeName || keyHost === host) return value
  }
  return undefined
}

function pct(used: number | undefined, total: number): number | undefined {
  if (used === undefined || !Number.isFinite(used) || total <= 0) return undefined
  return Math.round((used / total) * 1000) / 10
}

function shortName(name: string): string {
  // Nodes named by IP (10.170.40.138) keep the whole address: the first label alone would be
  // "10" for every node, collapsing the legend and tooltip into one name.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) return name
  const head = name.split('.')[0]
  return head.length <= 18 ? head : `…${head.slice(-16)}`
}

interface NodeUsage {
  name: string
  cpu?: number
  memory?: number
  disk?: number
  cpuUsed?: number
  cpuCap: number
  memUsed?: number
  memCap: number
}

export function NodesFleetCharts({
  clusterId,
  isActive,
  nodes,
  metrics,
  summary
}: NodesFleetChartsProps): React.JSX.Element {
  const { t } = useTranslation()
  const theme = useChartTheme()
  const navigateToResource = useClusterStore((s) => s.navigateToResource)
  const openResourceKind = useClusterStore((s) => s.openResourceKind)
  const openNode = (name: string): void => navigateToResource(clusterId, { kind: 'Nodes', namespace: '', name })
  const [range, setRange] = useState<HistoryRange>('1h')

  const byName = useMemo(() => new Map(metrics.map((m) => [m.name, m])), [metrics])
  const refetchInterval = useLiveRefetchInterval(isActive)
  const enabled = Boolean(clusterId) && isActive

  const diskQuery = useQuery({
    queryKey: ['nodes-disk-fullness', clusterId],
    enabled,
    refetchInterval,
    queryFn: async () => {
      for (const query of NODE_DISK_QUERIES) {
        const res = await window.api.prometheus.query({ clusterId, query })
        const map = diskPercentByNode(res.data)
        if (map.size > 0) return map
      }
      return new Map<string, number>()
    }
  })

  const historyQuery = useQuery({
    queryKey: ['nodes-usage-history', clusterId, range],
    enabled,
    refetchInterval: enabled ? 60_000 : false,
    placeholderData: (previous) => previous,
    queryFn: async () => {
      const end = Math.floor(Date.now() / 1000)
      const { seconds, step } = RANGE[range]
      const run = async (queries: readonly string[]): Promise<{ available: boolean; series: HistorySeries[] }> => {
        let available = false
        for (const query of queries) {
          const res = await window.api.prometheus.queryRange({ clusterId, query, start: end - seconds, end, step })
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

  const usage = useMemo<NodeUsage[]>(() => {
    const disk = diskQuery.data
    return nodes
      .map((node) => {
        const m = byName.get(node.name)
        const cpuCap = m?.cpuAllocatableCores ?? 0
        const memCap = m?.memoryAllocatableBytes ?? 0
        const diskValue = percentForNode(node.name, disk) ?? m?.diskUsagePercent
        return {
          name: node.name,
          cpu: pct(m?.cpuUsageCores, cpuCap),
          memory: pct(m?.memoryUsageBytes, memCap),
          disk: diskValue == null ? undefined : Math.round(diskValue * 10) / 10,
          cpuUsed: m?.cpuUsageCores,
          cpuCap,
          memUsed: m?.memoryUsageBytes,
          memCap
        }
      })
      .filter((row) => row.cpu != null || row.memory != null || row.disk != null)
      .sort((a, b) => peak(b) - peak(a))
  }, [nodes, byName, diskQuery.data])

  const history = historyQuery.data

  // Color follows the node in every chart: pick the featured nodes once (busiest now, or
  // busiest in history when live metrics are missing), then color them by name order.
  const featured = useMemo(() => {
    const names = usage.length
      ? usage.slice(0, MAX_NODES).map((row) => row.name)
      : [...(history?.cpu ?? []), ...(history?.memory ?? [])]
          .sort((a, b) => seriesPeak(b) - seriesPeak(a))
          .map((s) => s.name)
          .filter((name, i, all) => all.indexOf(name) === i)
          .slice(0, MAX_NODES)
    const sorted = [...names].sort((a, b) => a.localeCompare(b))
    return new Map(sorted.map((name, i) => [name, theme.series[i % theme.series.length]]))
  }, [usage, history, theme])

  const historyMissing = !historyQuery.isLoading && (!history?.available || (!history.cpu.length && !history.memory.length))

  return (
    <div className="ml-nodes-charts">
      <div className="ml-nodes-charts__toolbar">
        <span className="ml-nodes-charts__toolbar-label">{t('nodesOverview.charts.historyRange')}</span>
        <Segmented<HistoryRange>
          size="small"
          value={range}
          onChange={setRange}
          options={(['1h', '6h', '24h'] as const).map((value) => ({ value, label: t(`nodesOverview.charts.range${value}`) }))}
        />
      </div>

      <ChartCard
        title={t('nodesOverview.charts.cpuHistory')}
        hint={t('nodesOverview.charts.historyHint')}
        stat={latestPeak(history?.cpu)}
      >
        {historyMissing ? (
          <Empty label={t('nodesOverview.charts.noHistory')} />
        ) : (
          <HistoryChart
            theme={theme}
            series={history?.cpu ?? []}
            colors={featured}
            label={t('nodesOverview.charts.cpuHistory')}
            onOpen={openNode}
          />
        )}
      </ChartCard>

      <ChartCard
        title={t('nodesOverview.charts.memoryHistory')}
        hint={t('nodesOverview.charts.historyHint')}
        stat={latestPeak(history?.memory)}
      >
        {historyMissing ? (
          <Empty label={t('nodesOverview.charts.noHistory')} />
        ) : (
          <HistoryChart
            theme={theme}
            series={history?.memory ?? []}
            colors={featured}
            label={t('nodesOverview.charts.memoryHistory')}
            onOpen={openNode}
          />
        )}
      </ChartCard>

      <ChartCard
        title={t('nodesOverview.charts.utilization')}
        hint={
          usage.length > MAX_NODES
            ? t('nodesOverview.charts.busiestOf', { count: MAX_NODES, total: usage.length })
            : t('nodesOverview.charts.utilizationHint')
        }
      >
        {usage.length === 0 ? (
          <Empty label={t('nodesOverview.charts.noMetrics')} />
        ) : (
          <UtilizationChart theme={theme} rows={usage.filter((row) => featured.has(row.name))} colors={featured} onOpen={openNode} />
        )}
      </ChartCard>

      <ChartCard
        title={t('nodesOverview.charts.pods')}
        hint={t('nodesOverview.charts.clickPods')}
        stat={t('nodesOverview.charts.podsOfCapacity', {
          count: summary.runningPods + summary.pendingPods + summary.failedPods,
          capacity: summary.podCapacity
        })}
      >
        <PodStatus summary={summary} onOpen={() => openResourceKind(clusterId, 'Pods')} />
      </ChartCard>
    </div>
  )
}

function peak(row: NodeUsage): number {
  return Math.max(row.cpu ?? 0, row.memory ?? 0, row.disk ?? 0)
}

function latestPeak(series: HistorySeries[] | undefined): string | undefined {
  if (!series?.length) return undefined
  const top = Math.max(...series.map((s) => s.points[s.points.length - 1]?.[1] ?? 0))
  return `${Math.round(top)}%`
}

function niceMax(values: number[]): number {
  const top = Math.max(0, ...values)
  if (top >= 80) return 100
  return Math.min(100, Math.max(10, Math.ceil((top * 1.2) / 10) * 10))
}

function seriesPeak(s: HistorySeries): number {
  return s.points.reduce((top, p) => Math.max(top, p[1]), 0)
}

/** Match a Prometheus node label to a featured Kubernetes node (exact, then by host name). */
function featuredName(name: string, colors: Map<string, string>): string | undefined {
  if (colors.has(name)) return name
  const host = name.split('.')[0]
  for (const key of colors.keys()) if (key.split('.')[0] === host) return key
  return undefined
}

function HistoryChart({
  theme,
  series,
  colors,
  label,
  onOpen
}: {
  theme: ChartTheme
  series: HistorySeries[]
  colors: Map<string, string>
  label: string
  onOpen: (name: string) => void
}): React.JSX.Element {
  const option = useMemo<ChartOption>(() => {
    const shown = series
      .map((s) => ({ ...s, node: featuredName(s.name, colors) }))
      .filter((s): s is HistorySeries & { node: string } => s.node !== undefined)
      .sort((a, b) => a.node.localeCompare(b.node))
    const max = niceMax(shown.flatMap((s) => s.points.map((p) => p[1])))
    return {
      aria: { enabled: true },
      grid: { left: 4, right: 12, top: 30, bottom: 4, containLabel: true },
      legend: { ...legendBase(theme), type: 'scroll', data: shown.map((s) => shortName(s.node)) },
      tooltip: {
        ...tooltipBase(theme),
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: theme.axis, width: 1 } },
        formatter: (params: unknown) => {
          const rows = (Array.isArray(params) ? params : [params]) as Array<{
            color: string
            seriesName: string
            value: [number, number]
            axisValue: number
          }>
          if (!rows.length) return ''
          const time = new Date(rows[0].value[0]).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          return (
            tooltipTitle(time) +
            [...rows]
              .sort((a, b) => b.value[1] - a.value[1])
              .map((r) => tooltipRow(r.color, r.seriesName, `${r.value[1]}%`))
              .join('')
          )
        }
      },
      xAxis: timeAxis(theme),
      yAxis: { ...valueAxis(theme), min: 0, max, axisLabel: { ...valueAxis(theme).axisLabel, formatter: '{value}%' } },
      series: shown.map((s) => ({
        type: 'line' as const,
        name: shortName(s.node),
        data: s.points,
        color: colors.get(s.node),
        showSymbol: false,
        symbolSize: 8,
        lineStyle: { width: 2 },
        emphasis: { focus: 'series' as const },
        // Keep the full node name for the click handler.
        id: s.node
      }))
    }
  }, [series, colors, theme])

  return (
    <EChart
      option={option}
      height={220}
      ariaLabel={label}
      onClick={(event) => {
        if (typeof event.seriesId === 'string') onOpen(event.seriesId)
      }}
    />
  )
}

function UtilizationChart({
  theme,
  rows,
  colors,
  onOpen
}: {
  theme: ChartTheme
  rows: NodeUsage[]
  colors: Map<string, string>
  onOpen: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const option = useMemo<ChartOption>(() => {
    const ordered = [...rows].sort((a, b) => a.name.localeCompare(b.name))
    const metrics = [
      { key: 'cpu', label: t('nodesOverview.charts.cpuShort') },
      { key: 'memory', label: t('nodesOverview.charts.memoryShort') },
      { key: 'disk', label: t('nodesOverview.charts.diskShort') }
    ] as const
    const detail = (row: NodeUsage, key: (typeof metrics)[number]['key']): string => {
      const value = row[key]
      if (value == null) return '—'
      if (key === 'cpu' && row.cpuUsed != null) return `${value}% · ${formatCores(row.cpuUsed)} / ${formatCores(row.cpuCap)}`
      if (key === 'memory' && row.memUsed != null) return `${value}% · ${formatBytes(row.memUsed)} / ${formatBytes(row.memCap)}`
      return `${value}%`
    }
    return {
      aria: { enabled: true },
      grid: { left: 4, right: 30, top: 30, bottom: 4, containLabel: true },
      legend: { ...legendBase(theme), type: 'scroll', data: ordered.map((r) => shortName(r.name)) },
      tooltip: {
        ...tooltipBase(theme),
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: theme.grid, opacity: 0.45 } },
        formatter: (params: unknown) => {
          const list = (Array.isArray(params) ? params : [params]) as Array<{ dataIndex: number }>
          const metric = metrics[list[0]?.dataIndex ?? -1]
          if (!metric) return ''
          return (
            tooltipTitle(metric.label) +
            [...ordered]
              .sort((a, b) => (b[metric.key] ?? -1) - (a[metric.key] ?? -1))
              .map((row) => tooltipRow(colors.get(row.name) ?? theme.axis, shortName(row.name), detail(row, metric.key)))
              .join('')
          )
        }
      },
      xAxis: { ...categoryAxis(theme), data: metrics.map((m) => m.label), axisLabel: { ...categoryAxis(theme).axisLabel, color: theme.text, fontSize: 11 } },
      yAxis: { ...valueAxis(theme), min: 0, max: 100, axisLabel: { ...valueAxis(theme).axisLabel, formatter: '{value}%' } },
      series: [
        ...ordered.map((row) => ({
          type: 'bar' as const,
          id: row.name,
          name: shortName(row.name),
          data: metrics.map((m) => row[m.key] ?? null),
          color: colors.get(row.name),
          barMaxWidth: 18,
          barGap: '25%',
          barCategoryGap: '30%',
          itemStyle: { borderRadius: [4, 4, 0, 0] as [number, number, number, number] },
          emphasis: { focus: 'series' as const }
        })),
        // Threshold where a node is worth a look, in the warning tone. It sits on its own empty
        // series, not on the first node's bars: which node comes first changes as the busiest
        // nodes change, and the line was drawn in again (animated) on every refresh.
        {
          type: 'line' as const,
          id: 'hot-threshold',
          data: [],
          silent: true,
          tooltip: { show: false },
          markLine: {
            silent: true,
            animation: false,
            symbol: 'none',
            label: { show: true, position: 'end' as const, formatter: `${HOT}%`, color: theme.textMuted, fontSize: 10 },
            lineStyle: { color: theme.status.warning, type: 'dashed' as const, width: 1, opacity: 0.7 },
            data: [{ yAxis: HOT }]
          }
        }
      ]
    }
  }, [rows, colors, theme, t])

  return (
    <EChart
      option={option}
      height={220}
      ariaLabel={t('nodesOverview.charts.utilization')}
      onClick={(event) => {
        if (typeof event.seriesId === 'string') onOpen(event.seriesId)
      }}
    />
  )
}

function PodStatus({ summary, onOpen }: { summary: ClusterMetricsSummary; onOpen: () => void }): React.JSX.Element {
  const { t } = useTranslation()
  const parts = [
    { key: 'running', value: summary.runningPods, label: t('nodesOverview.charts.running') },
    { key: 'pending', value: summary.pendingPods, label: t('nodesOverview.charts.pending') },
    { key: 'failed', value: summary.failedPods, label: t('nodesOverview.charts.failed') }
  ] as const
  const total = parts.reduce((sum, p) => sum + p.value, 0)
  const capacityPct = summary.podCapacity > 0 ? Math.min(100, (total / summary.podCapacity) * 100) : 0

  return (
    <div className="ml-nodes-pods">
      <button type="button" className="ml-nodes-pods__bar" onClick={onOpen} aria-label={t('nodesOverview.charts.pods')}>
        {total === 0 ? <span className="ml-nodes-pods__seg ml-nodes-pods__seg--empty" style={{ flexGrow: 1 }} /> : null}
        {parts.map((p) =>
          p.value > 0 ? (
            <span
              key={p.key}
              className={`ml-nodes-pods__seg ml-nodes-pods__seg--${p.key}`}
              style={{ flexGrow: p.value }}
              title={`${p.label}: ${p.value}`}
            />
          ) : null
        )}
      </button>
      <ul className="ml-nodes-pods__legend">
        {parts.map((p) => (
          <li key={p.key}>
            <button type="button" className={`ml-nodes-pods__item${p.value === 0 ? ' is-zero' : ''}`} onClick={onOpen}>
              <span className={`ml-nodes-pods__dot ml-nodes-pods__dot--${p.key}`} aria-hidden />
              <span className="ml-nodes-pods__label">{p.label}</span>
              <strong className="ml-nodes-pods__count">{p.value}</strong>
              <span className="ml-nodes-pods__share">{total > 0 ? `${Math.round((p.value / total) * 100)}%` : '—'}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="ml-nodes-pods__capacity">
        <span>{t('nodesOverview.charts.podCapacity')}</span>
        <span className="ml-nodes-pods__capacity-track">
          <span style={{ width: `${capacityPct}%` }} />
        </span>
        <strong>{Math.round(capacityPct)}%</strong>
      </div>
    </div>
  )
}

function ChartCard({
  title,
  hint,
  stat,
  children
}: {
  title: string
  hint?: string
  stat?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="ml-nodes-chart">
      <header className="ml-nodes-chart__head">
        <div>
          <h3 className="ml-nodes-chart__title">{title}</h3>
          {hint ? <p className="ml-nodes-chart__hint">{hint}</p> : null}
        </div>
        {stat ? <span className="ml-nodes-chart__stat">{stat}</span> : null}
      </header>
      {children}
    </section>
  )
}

function Empty({ label }: { label: string }): React.JSX.Element {
  return <p className="ml-nodes-chart__empty">{label}</p>
}
