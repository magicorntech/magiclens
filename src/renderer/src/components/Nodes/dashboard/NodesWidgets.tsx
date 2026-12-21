import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Segmented, Tooltip } from 'antd'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, Flame, XCircle } from 'lucide-react'
import type { ClusterMetricsSummary } from '@shared/types/metrics'
import type { ResourceListItem } from '@shared/types/resource'
import { formatBytes, formatCores, percentOf } from '../../../format'
import { Icon } from '../../ui/Icon'
import { EChart } from '../../ui/chart/EChart'
import type { ChartOption } from '../../ui/chart/echarts'
import {
  crosshair,
  legendBase,
  timeAxis,
  tooltipBase,
  tooltipRow,
  tooltipTitle,
  useChartTheme,
  valueAxis,
  type ChartTheme
} from '../../ui/chart/chartTheme'
import { matchNodeName } from '../nodeNameMatch'
import { clusterHealthStatus, type NodeInsight, type TopConsumerEntry } from '../nodesOverviewUtils'
import { Widget, WidgetEmpty, type WidgetShell } from '../../Dashboard/Widget'
import {
  HOT_PERCENT,
  peakOf,
  shortNodeName,
  useUsageHistory,
  type HistoryRange,
  type HistorySeries,
  type NodeUsage
} from './useNodeFleet'

export type { WidgetShell } from '../../Dashboard/Widget'

type Tone = 'success' | 'warning' | 'danger'

function ToneIcon({ tone }: { tone: Tone }): React.JSX.Element {
  if (tone === 'warning') return <Icon icon={AlertTriangle} variant="action" />
  if (tone === 'danger') return <Icon icon={XCircle} variant="action" />
  return <Icon icon={CheckCircle2} variant="action" />
}

/* ── Fleet health ─────────────────────────────────────────────────────────────── */

export function FleetHealthWidget({
  shell,
  summary,
  rows,
  onOpenNode,
  onOpenPods
}: {
  shell: WidgetShell
  summary: ClusterMetricsSummary
  rows: NodeUsage[]
  onOpenNode: (name: string) => void
  onOpenPods: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const health = clusterHealthStatus(summary)
  const totalPods = summary.runningPods + summary.pendingPods + summary.failedPods
  const hot = rows.filter((r) => peakOf(r) >= HOT_PERCENT).sort((a, b) => peakOf(b) - peakOf(a))
  const notReady = rows.filter((r) => !r.ready)
  const label =
    health.tone === 'success'
      ? t('nodesOverview.health.healthy')
      : health.tone === 'warning'
        ? t('nodesOverview.health.warning')
        : t('nodesOverview.health.degraded')
  const message =
    health.tone === 'success'
      ? t('nodesOverview.health.healthyMsg')
      : health.tone === 'warning'
        ? t('nodesOverview.health.warningMsg', { pending: summary.pendingPods })
        : t('nodesOverview.health.degradedMsg', { notReady: summary.notReadyNodes, failed: summary.failedPods })

  return (
    <Widget {...shell} flush>
      <div className="ml-kpi">
        <div className={`ml-kpi__tile ml-kpi__status ml-kpi__status--${health.tone}`}>
          <span className="ml-kpi__label">{t('nodesOverview.health.cluster')}</span>
          <span className="ml-kpi__headline">
            <ToneIcon tone={health.tone} />
            {label}
          </span>
          <span className="ml-kpi__sub">{message}</span>
        </div>

        <button
          type="button"
          className="ml-kpi__tile"
          onClick={() => (notReady[0] ? onOpenNode(notReady[0].name) : undefined)}
          disabled={!notReady[0]}
        >
          <span className="ml-kpi__label">{t('nodesOverview.health.nodes')}</span>
          <span className="ml-kpi__figure">
            <strong>{summary.readyNodes}</strong>
            <span>/ {summary.totalNodes}</span>
            <em>{t('nodesOverview.widgets.readyWord')}</em>
          </span>
          <span className="ml-kpi__pips" aria-hidden>
            {rows.slice(0, 64).map((r) => (
              <span key={r.name} className={`ml-kpi__pip${r.ready ? '' : ' is-bad'}`} title={r.name} />
            ))}
          </span>
        </button>

        <button type="button" className="ml-kpi__tile" onClick={onOpenPods}>
          <span className="ml-kpi__label">{t('nodesOverview.health.pods')}</span>
          <span className="ml-kpi__figure">
            <strong>{totalPods}</strong>
            <em>{t('nodesOverview.widgets.scheduled')}</em>
          </span>
          <span className="ml-kpi__stack" aria-hidden>
            {totalPods === 0 ? <span className="is-empty" style={{ flexGrow: 1 }} /> : null}
            {summary.runningPods > 0 ? <span className="is-running" style={{ flexGrow: summary.runningPods }} /> : null}
            {summary.pendingPods > 0 ? <span className="is-pending" style={{ flexGrow: summary.pendingPods }} /> : null}
            {summary.failedPods > 0 ? <span className="is-failed" style={{ flexGrow: summary.failedPods }} /> : null}
          </span>
          <span className="ml-kpi__legend">
            <span><i className="is-running" />{summary.runningPods} {t('nodesOverview.charts.running').toLowerCase()}</span>
            <span><i className="is-pending" />{summary.pendingPods} {t('nodesOverview.charts.pending').toLowerCase()}</span>
            <span><i className="is-failed" />{summary.failedPods} {t('nodesOverview.charts.failed').toLowerCase()}</span>
          </span>
        </button>

        <button
          type="button"
          className={`ml-kpi__tile${hot.length ? ' ml-kpi__tile--warn' : ''}`}
          onClick={() => (hot[0] ? onOpenNode(hot[0].name) : undefined)}
          disabled={!hot[0]}
        >
          <span className="ml-kpi__label">{t('nodesOverview.widgets.pressure')}</span>
          <span className="ml-kpi__figure">
            <strong>{hot.length}</strong>
            <em>{t('nodesOverview.widgets.hotNodes', { percent: HOT_PERCENT })}</em>
          </span>
          <span className="ml-kpi__sub ml-kpi__sub--mono">
            {hot.length ? (
              <>
                <Icon icon={Flame} variant="micro" />
                {hot
                  .slice(0, 2)
                  .map((r) => `${shortNodeName(r.name)} ${Math.round(peakOf(r))}%`)
                  .join(' · ')}
              </>
            ) : (
              t('nodesOverview.widgets.noPressure')
            )}
          </span>
        </button>
      </div>
    </Widget>
  )
}

/* ── Capacity rings ───────────────────────────────────────────────────────────── */

function Ring({ value, tone, children }: { value?: number; tone: string; children: ReactNode }): React.JSX.Element {
  const r = 42
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(100, value ?? 0))
  return (
    <div className={`ml-ring ml-ring--${tone}${v >= HOT_PERCENT ? ' is-hot' : ''}`}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="ml-ring__track" cx="50" cy="50" r={r} />
        {value != null ? (
          <circle
            className="ml-ring__fill"
            cx="50"
            cy="50"
            r={r}
            strokeDasharray={`${(v / 100) * c} ${c}`}
            transform="rotate(-90 50 50)"
          />
        ) : null}
        <line className="ml-ring__mark" x1="50" y1="2" x2="50" y2="12" transform={`rotate(${HOT_PERCENT * 3.6} 50 50)`} />
      </svg>
      <div className="ml-ring__center">{children}</div>
    </div>
  )
}

export function CapacityWidget({ shell, summary }: { shell: WidgetShell; summary: ClusterMetricsSummary }): React.JSX.Element {
  const { t } = useTranslation()
  const totalPods = summary.runningPods + summary.pendingPods + summary.failedPods
  const items = [
    {
      key: 'cpu',
      label: t('nodesOverview.usage.cpu'),
      value: percentOf(summary.cpuUsageCores, summary.cpuAllocatableCores),
      used: summary.cpuUsageCores != null ? formatCores(summary.cpuUsageCores) : '—',
      cap: formatCores(summary.cpuAllocatableCores)
    },
    {
      key: 'memory',
      label: t('nodesOverview.usage.memory'),
      value: percentOf(summary.memoryUsageBytes, summary.memoryAllocatableBytes),
      used: summary.memoryUsageBytes != null ? formatBytes(summary.memoryUsageBytes) : '—',
      cap: formatBytes(summary.memoryAllocatableBytes)
    },
    {
      key: 'pods',
      label: t('nodesOverview.usage.pods'),
      value: percentOf(totalPods, summary.podCapacity),
      used: String(totalPods),
      cap: String(summary.podCapacity)
    }
  ]
  return (
    <Widget {...shell} hint={t('nodesOverview.widgets.capacityHint')}>
      <div className="ml-capacity">
        {items.map((item) => (
          <div key={item.key} className="ml-capacity__item">
            <Ring value={item.value} tone={item.key}>
              <strong>{item.value != null ? Math.round(item.value) : '—'}</strong>
              {item.value != null ? <small>%</small> : null}
            </Ring>
            <span className="ml-capacity__label">{item.label}</span>
            <span className="ml-capacity__amount">
              {item.used} <span>/ {item.cap}</span>
            </span>
          </div>
        ))}
      </div>
      {!summary.metricsAvailable ? <WidgetEmpty>{t('clusterOverview.metricsUnavailable')}</WidgetEmpty> : null}
    </Widget>
  )
}

/* ── Node map ─────────────────────────────────────────────────────────────────── */

type MapMetric = 'cpu' | 'memory' | 'disk' | 'pods'

export function NodeMapWidget({
  shell,
  rows,
  onOpenNode
}: {
  shell: WidgetShell
  rows: NodeUsage[]
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [metric, setMetric] = useState<MapMetric>('cpu')
  const maxPods = Math.max(1, ...rows.map((r) => r.pods))
  const valueOf = (r: NodeUsage): number | undefined => (metric === 'pods' ? (r.pods / maxPods) * 100 : r[metric])
  const sorted = useMemo(() => [...rows].sort((a, b) => a.name.localeCompare(b.name)), [rows])
  const options = (['cpu', 'memory', 'disk', 'pods'] as const).map((value) => ({
    value,
    label: t(`nodesOverview.widgets.metric.${value}`)
  }))

  return (
    <Widget
      {...shell}
      hint={t('nodesOverview.widgets.mapHint')}
      extra={<Segmented<MapMetric> size="small" value={metric} onChange={setMetric} options={options} />}
    >
      {rows.length === 0 ? (
        <WidgetEmpty>{t('nodesOverview.emptyTitle')}</WidgetEmpty>
      ) : (
        <>
          <div className={`ml-node-map ml-node-map--${metric}`} role="list">
            {sorted.map((r) => {
              const v = valueOf(r)
              const shown = metric === 'pods' ? String(r.pods) : v != null ? `${Math.round(v)}%` : '—'
              const hot = metric !== 'pods' && v != null && v >= HOT_PERCENT
              return (
                <Tooltip
                  key={r.name}
                  mouseEnterDelay={0.25}
                  title={
                    <div className="ml-node-map__tip">
                      <strong>{r.name}</strong>
                      <span>{r.ready ? t('nodesOverview.widgets.ready') : t('nodesOverview.widgets.notReady')}{r.roles ? ` · ${r.roles}` : ''}</span>
                      <span>CPU {r.cpu != null ? `${r.cpu}%` : '—'} · {t('nodesOverview.charts.memoryShort')} {r.memory != null ? `${r.memory}%` : '—'} · {t('nodesOverview.charts.diskShort')} {r.disk != null ? `${r.disk}%` : '—'}</span>
                      <span>{t('nodesOverview.widgets.podsCount', { count: r.pods })}</span>
                    </div>
                  }
                >
                  <button
                    type="button"
                    role="listitem"
                    className={`ml-node-map__tile${hot ? ' is-hot' : ''}${r.ready ? '' : ' is-down'}${v == null ? ' is-nodata' : ''}`}
                    style={{ '--p': v != null ? Math.round(v) : 0 } as React.CSSProperties}
                    onClick={() => onOpenNode(r.name)}
                    aria-label={`${r.name}: ${shown}`}
                  >
                    <span className="ml-node-map__name">{shortNodeName(r.name)}</span>
                    <span className="ml-node-map__value">{shown}</span>
                    {r.ready ? null : <span className="ml-node-map__flag">{t('nodesOverview.widgets.notReady')}</span>}
                  </button>
                </Tooltip>
              )
            })}
          </div>
          <div className="ml-node-map__scale" aria-hidden>
            <span>0%</span>
            <span className={`ml-node-map__gradient ml-node-map__gradient--${metric}`} />
            <span>{metric === 'pods' ? t('nodesOverview.widgets.mostPods') : '100%'}</span>
          </div>
        </>
      )}
    </Widget>
  )
}

/* ── Usage over time ──────────────────────────────────────────────────────────── */

const MAX_LINES = 8

function niceMax(values: number[]): number {
  const top = Math.max(0, ...values)
  if (top >= 80) return 100
  return Math.min(100, Math.max(10, Math.ceil((top * 1.2) / 10) * 10))
}

function seriesPeak(s: HistorySeries): number {
  return s.points.reduce((top, p) => Math.max(top, p[1]), 0)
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
      .map((s) => ({ ...s, node: matchNodeName(s.name, colors.keys()) }))
      .filter((s): s is HistorySeries & { node: string } => s.node !== undefined)
      // One line per node: ECharts rejects two series with the same id (the whole view crashed).
      .filter((s, i, all) => all.findIndex((other) => other.node === s.node) === i)
      .sort((a, b) => a.node.localeCompare(b.node))
    const max = niceMax(shown.flatMap((s) => s.points.map((p) => p[1])))
    return {
      aria: { enabled: true },
      grid: { left: 4, right: 12, top: 30, bottom: 4, containLabel: true },
      legend: { ...legendBase(theme), type: 'scroll', data: shown.map((s) => shortNodeName(s.node)) },
      tooltip: {
        ...tooltipBase(theme),
        trigger: 'axis',
        axisPointer: crosshair(theme),
        formatter: (params: unknown) => {
          const list = (Array.isArray(params) ? params : [params]) as Array<{
            color: string
            seriesName: string
            value: [number, number]
          }>
          if (!list.length) return ''
          const time = new Date(list[0].value[0]).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          return (
            tooltipTitle(time) +
            [...list]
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
        name: shortNodeName(s.node),
        data: s.points,
        color: colors.get(s.node),
        showSymbol: false,
        symbolSize: 8,
        smooth: 0.25,
        lineStyle: { width: 1.75 },
        emphasis: { focus: 'series' as const },
        id: s.node
      }))
    }
  }, [series, colors, theme])

  return (
    <EChart
      option={option}
      height={230}
      ariaLabel={label}
      onClick={(event) => {
        if (typeof event.seriesId === 'string') onOpen(event.seriesId)
      }}
    />
  )
}

function latestPeak(series: HistorySeries[]): number | undefined {
  if (!series.length) return undefined
  return Math.max(...series.map((s) => s.points[s.points.length - 1]?.[1] ?? 0))
}

export function UsageHistoryWidget({
  shell,
  clusterId,
  isActive,
  rows,
  onOpenNode
}: {
  shell: WidgetShell
  clusterId: string
  isActive: boolean
  rows: NodeUsage[]
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const theme = useChartTheme()
  const [range, setRange] = useState<HistoryRange>('1h')
  const history = useUsageHistory(clusterId, isActive, range)

  // A node keeps its color in both charts: the busiest nodes now (or in history when live
  // metrics are missing) get a line, colored by name order.
  const colors = useMemo(() => {
    const live = rows.filter((r) => r.cpu != null || r.memory != null)
    const names = live.length
      ? [...live].sort((a, b) => peakOf(b) - peakOf(a)).slice(0, MAX_LINES).map((r) => r.name)
      : [...history.cpu, ...history.memory]
          .sort((a, b) => seriesPeak(b) - seriesPeak(a))
          .map((s) => s.name)
          .filter((name, i, all) => all.indexOf(name) === i)
          .slice(0, MAX_LINES)
    return new Map([...names].sort((a, b) => a.localeCompare(b)).map((name, i) => [name, theme.series[i % theme.series.length]]))
  }, [rows, history.cpu, history.memory, theme])

  const missing = !history.loading && !history.available
  const cpuNow = latestPeak(history.cpu)
  const memNow = latestPeak(history.memory)

  return (
    <Widget
      {...shell}
      hint={missing ? undefined : t('nodesOverview.charts.historyHint')}
      extra={
        missing ? undefined : (
          <Segmented<HistoryRange>
            size="small"
            value={range}
            onChange={setRange}
            options={(['1h', '6h', '24h'] as const).map((value) => ({ value, label: t(`nodesOverview.charts.range${value}`) }))}
          />
        )
      }
    >
      {missing ? (
        <WidgetEmpty>{t('nodesOverview.widgets.historyMissing')}</WidgetEmpty>
      ) : (
        <div className="ml-usage-history">
          <div className="ml-usage-history__chart">
            <div className="ml-usage-history__head">
              <span className="ml-usage-history__swatch ml-usage-history__swatch--cpu" />
              {t('nodesOverview.charts.cpuHistory')}
              {cpuNow != null ? <strong>{t('nodesOverview.widgets.peakNow', { value: Math.round(cpuNow) })}</strong> : null}
            </div>
            <HistoryChart theme={theme} series={history.cpu} colors={colors} label={t('nodesOverview.charts.cpuHistory')} onOpen={onOpenNode} />
          </div>
          <div className="ml-usage-history__chart">
            <div className="ml-usage-history__head">
              <span className="ml-usage-history__swatch ml-usage-history__swatch--memory" />
              {t('nodesOverview.charts.memoryHistory')}
              {memNow != null ? <strong>{t('nodesOverview.widgets.peakNow', { value: Math.round(memNow) })}</strong> : null}
            </div>
            <HistoryChart theme={theme} series={history.memory} colors={colors} label={t('nodesOverview.charts.memoryHistory')} onOpen={onOpenNode} />
          </div>
        </div>
      )}
    </Widget>
  )
}

/* ── Utilization by node ──────────────────────────────────────────────────────── */

type SortKey = 'cpu' | 'memory' | 'disk' | 'name'

function UsageBar({ kind, value, detail }: { kind: 'cpu' | 'memory' | 'disk'; value?: number; detail?: string }): React.JSX.Element {
  const hot = value != null && value >= HOT_PERCENT
  return (
    <span className={`ml-util__metric ml-util__metric--${kind}${hot ? ' is-hot' : ''}`} title={detail}>
      <span className="ml-util__track">
        {value != null ? <span className="ml-util__fill" style={{ width: `${Math.max(1.5, Math.min(100, value))}%` }} /> : null}
        <span className="ml-util__mark" style={{ left: `${HOT_PERCENT}%` }} />
      </span>
      <span className="ml-util__value">{value != null ? `${Math.round(value)}%` : '—'}</span>
    </span>
  )
}

export function UtilizationWidget({
  shell,
  rows,
  onOpenNode
}: {
  shell: WidgetShell
  rows: NodeUsage[]
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [sort, setSort] = useState<SortKey>('cpu')
  const sorted = useMemo(() => {
    const list = [...rows]
    if (sort === 'name') return list.sort((a, b) => a.name.localeCompare(b.name))
    return list.sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1))
  }, [rows, sort])
  const hasMetrics = rows.some((r) => r.cpu != null || r.memory != null || r.disk != null)

  return (
    <Widget
      {...shell}
      hint={t('nodesOverview.widgets.utilHint', { percent: HOT_PERCENT })}
      extra={
        <Segmented<SortKey>
          size="small"
          value={sort}
          onChange={setSort}
          options={(['cpu', 'memory', 'disk', 'name'] as const).map((value) => ({
            value,
            label: t(`nodesOverview.widgets.sort.${value}`)
          }))}
        />
      }
      flush
    >
      {!hasMetrics ? (
        <WidgetEmpty>{t('nodesOverview.charts.noMetrics')}</WidgetEmpty>
      ) : (
        <div className="ml-util">
          <div className="ml-util__row ml-util__row--head" aria-hidden>
            <span>{t('nodesOverview.widgets.node')}</span>
            <span>{t('nodesOverview.charts.cpuShort')}</span>
            <span>{t('nodesOverview.charts.memoryShort')}</span>
            <span>{t('nodesOverview.charts.diskShort')}</span>
          </div>
          <div className="ml-util__body">
            {sorted.map((r) => (
              <button key={r.name} type="button" className="ml-util__row" onClick={() => onOpenNode(r.name)}>
                <span className="ml-util__name">
                  <span className={`ml-util__dot${r.ready ? '' : ' is-bad'}`} aria-label={r.ready ? t('nodesOverview.widgets.ready') : t('nodesOverview.widgets.notReady')} />
                  <span className="ml-util__label">{r.name}</span>
                </span>
                <UsageBar
                  kind="cpu"
                  value={r.cpu}
                  detail={r.cpuUsed != null ? `${formatCores(r.cpuUsed)} / ${formatCores(r.cpuCap)}` : undefined}
                />
                <UsageBar
                  kind="memory"
                  value={r.memory}
                  detail={r.memUsed != null ? `${formatBytes(r.memUsed)} / ${formatBytes(r.memCap)}` : undefined}
                />
                <UsageBar kind="disk" value={r.disk} />
              </button>
            ))}
          </div>
        </div>
      )}
    </Widget>
  )
}

/* ── Pod status donut ─────────────────────────────────────────────────────────── */

export function PodStatusWidget({
  shell,
  summary,
  onOpenPods
}: {
  shell: WidgetShell
  summary: ClusterMetricsSummary
  onOpenPods: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const parts = [
    { key: 'running', value: summary.runningPods, label: t('nodesOverview.charts.running') },
    { key: 'pending', value: summary.pendingPods, label: t('nodesOverview.charts.pending') },
    { key: 'failed', value: summary.failedPods, label: t('nodesOverview.charts.failed') }
  ] as const
  const total = parts.reduce((sum, p) => sum + p.value, 0)
  const capacityPct = summary.podCapacity > 0 ? Math.min(100, (total / summary.podCapacity) * 100) : 0
  const r = 38
  const c = 2 * Math.PI * r
  let offset = 0

  return (
    <Widget {...shell} stat={t('nodesOverview.charts.podsOfCapacity', { count: total, capacity: summary.podCapacity })}>
      <div className="ml-donut">
        <button type="button" className="ml-donut__chart" onClick={onOpenPods} aria-label={t('nodesOverview.charts.pods')}>
          <svg viewBox="0 0 100 100" aria-hidden>
            <circle className="ml-donut__track" cx="50" cy="50" r={r} />
            {parts.map((p) => {
              if (p.value <= 0 || total === 0) return null
              const len = (p.value / total) * c
              // A hairline gap between segments so a thin pending slice still reads on its own.
              const gap = parts.filter((x) => x.value > 0).length > 1 ? 1.2 : 0
              const el = (
                <circle
                  key={p.key}
                  className={`ml-donut__seg ml-donut__seg--${p.key}`}
                  cx="50"
                  cy="50"
                  r={r}
                  strokeDasharray={`${Math.max(0.6, len - gap)} ${c}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 50 50)"
                />
              )
              offset += len
              return el
            })}
          </svg>
          <span className="ml-donut__center">
            <strong>{total}</strong>
            <small>{t('nodesOverview.health.pods').toLowerCase()}</small>
          </span>
        </button>
        <ul className="ml-donut__legend">
          {parts.map((p) => (
            <li key={p.key}>
              <button type="button" className={p.value === 0 ? 'is-zero' : undefined} onClick={onOpenPods}>
                <span className={`ml-donut__dot ml-donut__dot--${p.key}`} aria-hidden />
                <span className="ml-donut__label">{p.label}</span>
                <strong>{p.value}</strong>
                <span className="ml-donut__share">{total > 0 ? `${Math.round((p.value / total) * 100)}%` : '—'}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="ml-donut__capacity">
        <span>{t('nodesOverview.charts.podCapacity')}</span>
        <span className="ml-donut__capacity-track">
          <span style={{ width: `${capacityPct}%` }} />
        </span>
        <strong>{Math.round(capacityPct)}%</strong>
      </div>
    </Widget>
  )
}

/* ── Top consumers ────────────────────────────────────────────────────────────── */

type ConsumerTab = 'cpu' | 'memory' | 'pods' | 'restarts'

export function TopConsumersWidget({
  shell,
  lists,
  onOpenNode
}: {
  shell: WidgetShell
  lists: Record<ConsumerTab, TopConsumerEntry[]>
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [tab, setTab] = useState<ConsumerTab>('cpu')
  const entries = lists[tab]
  const maxAmount = Math.max(0, ...entries.map((e) => e.amount ?? 0))
  const barOf = (e: TopConsumerEntry): number =>
    e.percent !== undefined ? Math.min(100, e.percent) : e.amount !== undefined && maxAmount > 0 ? (e.amount / maxAmount) * 100 : 0

  return (
    <Widget
      {...shell}
      extra={
        <Segmented<ConsumerTab>
          size="small"
          value={tab}
          onChange={setTab}
          options={(['cpu', 'memory', 'pods', 'restarts'] as const).map((value) => ({
            value,
            label: t(`nodesOverview.widgets.consumer.${value}`)
          }))}
        />
      }
    >
      {entries.length === 0 ? (
        <WidgetEmpty>{t(`nodesOverview.widgets.consumerEmpty.${tab}`)}</WidgetEmpty>
      ) : (
        <ol className={`ml-top-list ml-top-list--${tab}`}>
          {entries.map((entry, i) => (
            <li key={entry.name}>
              <button type="button" onClick={() => entry.targetNode && onOpenNode(entry.targetNode)} disabled={!entry.targetNode}>
                <span className="ml-top-list__rank">{i + 1}</span>
                <span className="ml-top-list__name">{entry.name}</span>
                <span className="ml-top-list__value">{entry.value}</span>
                <span className="ml-top-list__bar" aria-hidden>
                  <span style={{ width: `max(${barOf(entry)}%, 3px)` }} />
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </Widget>
  )
}

/* ── Quick insights ───────────────────────────────────────────────────────────── */

export function QuickInsightsWidget({
  shell,
  insights,
  onOpenNode
}: {
  shell: WidgetShell
  insights: NodeInsight[]
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Widget {...shell}>
      {insights.length === 0 ? (
        <WidgetEmpty>{t('nodesOverview.charts.noMetrics')}</WidgetEmpty>
      ) : (
        <div className="ml-insights">
          {insights.map((insight) => {
            const clickable = Boolean(insight.targetNode) && insight.value !== 'None'
            return (
              <button
                key={insight.label}
                type="button"
                className={`ml-insights__item ml-insights__item--${insight.tone ?? 'default'}`}
                title={insight.detail}
                disabled={!clickable}
                onClick={() => insight.targetNode && onOpenNode(insight.targetNode)}
              >
                <span className="ml-insights__label">{insight.label}</span>
                <span className="ml-insights__value">{insight.value}</span>
                {insight.detail ? <span className="ml-insights__detail">{insight.detail}</span> : null}
              </button>
            )
          })}
        </div>
      )}
    </Widget>
  )
}

/* ── Fleet shape: versions and roles ──────────────────────────────────────────── */

export function FleetShareWidget({
  shell,
  nodes,
  keyOf,
  chip,
  onOpenNode
}: {
  shell: WidgetShell
  nodes: ResourceListItem[]
  keyOf: (node: ResourceListItem) => string
  chip: { label: string; tone: 'good' | 'warn' | 'bad' }
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const rows = useMemo(() => {
    const map = new Map<string, ResourceListItem[]>()
    for (const n of nodes) {
      const k = keyOf(n)
      map.set(k, [...(map.get(k) ?? []), n])
    }
    return [...map.entries()].map(([label, list]) => ({ label, list })).sort((a, b) => b.list.length - a.list.length)
  }, [nodes, keyOf])

  return (
    <Widget {...shell} stat={<span className={`ml-widget-chip ml-widget-chip--${chip.tone}`}>{chip.label}</span>}>
      {rows.length === 0 ? (
        <WidgetEmpty>{t('nodesOverview.emptyTitle')}</WidgetEmpty>
      ) : (
        <>
          <div className="ml-share__stack" aria-hidden>
            {rows.map((row, i) => (
              <span key={row.label} style={{ flexGrow: row.list.length, background: `var(--ml-chart-${(i % 8) + 1})` }} />
            ))}
          </div>
          <ul className="ml-share__list">
            {rows.map((row, i) => (
              <li key={row.label}>
                <button type="button" onClick={() => onOpenNode(row.list[0].name)}>
                  <span className="ml-share__dot" style={{ background: `var(--ml-chart-${(i % 8) + 1})` }} aria-hidden />
                  <span className="ml-share__label">{row.label}</span>
                  <strong>{row.list.length}</strong>
                  <span className="ml-share__pct">{Math.round((row.list.length / nodes.length) * 100)}%</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Widget>
  )
}

/* ── Workloads (cluster counts) ───────────────────────────────────────────────── */

export function WorkloadCountsWidget({
  shell,
  items
}: {
  shell: WidgetShell
  items: Array<{ key: string; label: string; value: number; tone?: 'warn'; onClick: () => void }>
}): React.JSX.Element {
  return (
    <Widget {...shell}>
      <div className="ml-counts">
        {items.map((item) => (
          <button key={item.key} type="button" className={`ml-counts__item${item.tone ? ` is-${item.tone}` : ''}`} onClick={item.onClick}>
            <span className="ml-counts__label">{item.label}</span>
            <strong className="ml-counts__value">{item.value}</strong>
          </button>
        ))}
      </div>
    </Widget>
  )
}
