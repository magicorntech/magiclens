import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Segmented, Tooltip } from 'antd'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, Flame, XCircle } from 'lucide-react'
import type { ClusterMetricsSummary } from '@shared/types/metrics'
import type { ResourceListItem } from '@shared/types/resource'
import { formatBytes, formatCores, percentOf } from '../../../format'
import { Icon } from '../../ui/Icon'
import { HOT_PERCENT, isHot } from '../nodeThresholds'
import {
  clusterHealthTone,
  type HealthTone,
  type LoadState,
  type NodeInsight,
  type TopConsumerEntry
} from '../nodesOverviewUtils'
import { Widget, WidgetEmpty, WidgetSkeleton, type WidgetShell } from '../../Dashboard/Widget'
import { peakOf, shortNodeName, type NodeUsage } from './useNodeFleet'

export type { WidgetShell } from '../../Dashboard/Widget'
export { UsageHistoryWidget } from './UsageHistoryWidget'

/** Pips drawn in the Nodes tile; a larger fleet shows the rest as "+N". */
const MAX_PIPS = 64

function ToneIcon({ tone }: { tone: HealthTone }): React.JSX.Element {
  if (tone === 'warning') return <Icon icon={AlertTriangle} variant="action" />
  if (tone === 'danger') return <Icon icon={XCircle} variant="action" />
  return <Icon icon={CheckCircle2} variant="action" />
}

/** A KPI tile: a button when it opens something, plain content when there is nothing to open. */
function KpiTile({
  className = '',
  onClick,
  children
}: {
  className?: string
  onClick?: () => void
  children: ReactNode
}): React.JSX.Element {
  const cls = `ml-kpi__tile${className ? ` ${className}` : ''}`
  return onClick ? (
    <button type="button" className={cls} onClick={onClick}>
      {children}
    </button>
  ) : (
    <div className={cls}>{children}</div>
  )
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
  const tone = clusterHealthTone(summary)
  const totalPods = summary.runningPods + summary.pendingPods + summary.failedPods
  const hot = rows.filter((r) => isHot(peakOf(r))).sort((a, b) => peakOf(b) - peakOf(a))
  const firstNotReady = rows.find((r) => !r.ready)
  const label =
    tone === 'success'
      ? t('nodesOverview.health.healthy')
      : tone === 'warning'
        ? t('nodesOverview.health.warning')
        : t('nodesOverview.health.degraded')
  const message =
    tone === 'success'
      ? t('nodesOverview.health.healthyMsg')
      : tone === 'warning'
        ? t('nodesOverview.health.warningMsg', { pending: summary.pendingPods })
        : t('nodesOverview.health.degradedMsg', { notReady: summary.notReadyNodes, failed: summary.failedPods })

  return (
    <Widget {...shell} flush>
      <div className="ml-kpi">
        <div className={`ml-kpi__tile ml-kpi__status ml-kpi__status--${tone}`}>
          <span className="ml-kpi__label">{t('nodesOverview.health.cluster')}</span>
          <span className="ml-kpi__headline">
            <ToneIcon tone={tone} />
            {label}
          </span>
          <span className="ml-kpi__sub">{message}</span>
        </div>

        <KpiTile onClick={firstNotReady ? () => onOpenNode(firstNotReady.name) : undefined}>
          <span className="ml-kpi__label">{t('nodesOverview.health.nodes')}</span>
          <span className="ml-kpi__figure">
            <strong>{summary.readyNodes}</strong>
            <span>/ {summary.totalNodes}</span>
            <em>{t('nodesOverview.widgets.readyWord')}</em>
          </span>
          {/* Decorative: the figure above says how many are ready. */}
          <span className="ml-kpi__pips" aria-hidden>
            {rows.slice(0, MAX_PIPS).map((r) => (
              <span key={r.name} className={`ml-kpi__pip${r.ready ? '' : ' is-bad'}`} title={r.name} />
            ))}
            {rows.length > MAX_PIPS ? <span className="ml-kpi__pips-more">+{rows.length - MAX_PIPS}</span> : null}
          </span>
        </KpiTile>

        <KpiTile onClick={onOpenPods}>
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
            <span><i className="is-running" />{t('nodesOverview.health.running', { count: summary.runningPods })}</span>
            <span><i className="is-pending" />{t('nodesOverview.health.pending', { count: summary.pendingPods })}</span>
            <span><i className="is-failed" />{t('nodesOverview.health.failed', { count: summary.failedPods })}</span>
          </span>
        </KpiTile>

        <KpiTile className={hot.length ? 'ml-kpi__tile--warn' : ''} onClick={hot[0] ? () => onOpenNode(hot[0].name) : undefined}>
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
        </KpiTile>
      </div>
    </Widget>
  )
}

/* ── Capacity rings ───────────────────────────────────────────────────────────── */

function Ring({ value, metric, children }: { value?: number; metric: string; children: ReactNode }): React.JSX.Element {
  const r = 42
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(100, value ?? 0))
  return (
    <div className={`ml-ring ml-ring--${metric}${isHot(value) ? ' is-hot' : ''}`}>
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
    <Widget {...shell} hint={t('nodesOverview.widgets.capacityHintAt', { percent: HOT_PERCENT })}>
      <div className="ml-capacity">
        {items.map((item) => (
          <div key={item.key} className="ml-capacity__item">
            <Ring value={item.value} metric={item.key}>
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

/* ── Reserved capacity ────────────────────────────────────────────────────────── */

/**
 * Capacity against allocatable: the slice kept for the kubelet and the system, which workloads
 * can never schedule into. Easy to overlook when sizing a cluster.
 */
export function ReservedCapacityWidget({ shell, summary }: { shell: WidgetShell; summary: ClusterMetricsSummary }): React.JSX.Element {
  const { t } = useTranslation()
  const cpuReserved = Math.max(0, summary.cpuCapacityCores - summary.cpuAllocatableCores)
  const memReserved = Math.max(0, summary.memoryCapacityBytes - summary.memoryAllocatableBytes)
  const podsUsed = summary.runningPods + summary.pendingPods + summary.failedPods
  // A share of a capacity the cluster did not report is unknown, not 0%.
  const share = (key: 'ofCapacity' | 'used', part: number, whole: number): string => {
    const percent = percentOf(part, whole)
    return percent === undefined ? '—' : t(`nodesOverview.reserved.${key}`, { percent })
  }
  const facts = [
    {
      key: 'cpuCapacity',
      label: t('clusterOverview.cpuCapacity'),
      value: formatCores(summary.cpuCapacityCores),
      note: t('nodesOverview.reserved.allocatable', { value: formatCores(summary.cpuAllocatableCores) })
    },
    {
      key: 'cpuReserved',
      label: t('nodesOverview.reserved.cpuReserved'),
      value: formatCores(cpuReserved),
      note: share('ofCapacity', cpuReserved, summary.cpuCapacityCores)
    },
    {
      key: 'memCapacity',
      label: t('clusterOverview.memCapacity'),
      value: formatBytes(summary.memoryCapacityBytes),
      note: t('nodesOverview.reserved.allocatable', { value: formatBytes(summary.memoryAllocatableBytes) })
    },
    {
      key: 'memReserved',
      label: t('nodesOverview.reserved.memoryReserved'),
      value: formatBytes(memReserved),
      note: share('ofCapacity', memReserved, summary.memoryCapacityBytes)
    },
    {
      key: 'pods',
      label: t('nodesOverview.usage.pods'),
      value: `${podsUsed} / ${summary.podCapacity}`,
      note: share('used', podsUsed, summary.podCapacity)
    },
    {
      key: 'nodes',
      label: t('nodesOverview.health.nodes'),
      value: `${summary.readyNodes} / ${summary.totalNodes}`,
      note:
        summary.notReadyNodes > 0
          ? t('nodesOverview.health.notReady', { count: summary.notReadyNodes })
          : t('nodesOverview.reserved.allReady')
    }
  ]
  return (
    <Widget {...shell}>
      <dl className="ml-facts">
        {facts.map((fact) => (
          <div key={fact.key} className="ml-facts__item">
            <dt className="ml-facts__label">{fact.label}</dt>
            <dd className="ml-facts__value">{fact.value}</dd>
            <dd className="ml-facts__note">{fact.note}</dd>
          </div>
        ))}
      </dl>
    </Widget>
  )
}

/* ── Node map ─────────────────────────────────────────────────────────────────── */

type MapMetric = 'cpu' | 'memory' | 'disk' | 'pods'
const MAP_METRICS = ['cpu', 'memory', 'disk', 'pods'] as const

export function NodeMapWidget({
  shell,
  rows,
  loading,
  onOpenNode
}: {
  shell: WidgetShell
  rows: NodeUsage[]
  /** The node list has not arrived yet. */
  loading?: boolean
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [metric, setMetric] = useState<MapMetric>('cpu')
  const maxPods = Math.max(1, ...rows.map((r) => r.pods ?? 0))
  const valueOf = (r: NodeUsage): number | undefined =>
    metric === 'pods' ? (r.pods == null ? undefined : (r.pods / maxPods) * 100) : r[metric]
  const sorted = useMemo(() => [...rows].sort((a, b) => a.name.localeCompare(b.name)), [rows])
  const percentText = (value: number | undefined): string => (value != null ? `${value}%` : '—')

  return (
    <Widget
      {...shell}
      hint={t('nodesOverview.widgets.mapHint')}
      extra={
        <Segmented<MapMetric>
          size="small"
          aria-label={t('nodesOverview.widgets.mapMetric')}
          value={metric}
          onChange={setMetric}
          options={MAP_METRICS.map((value) => ({ value, label: t(`nodesOverview.widgets.metric.${value}`) }))}
        />
      }
    >
      {rows.length === 0 ? (
        loading ? (
          <WidgetSkeleton blocks={[56, 56]} />
        ) : (
          <WidgetEmpty>{t('nodesOverview.emptyTitle')}</WidgetEmpty>
        )
      ) : (
        <>
          <ul className={`ml-node-map ml-node-map--${metric}`}>
            {sorted.map((r) => {
              const v = valueOf(r)
              const shown = metric === 'pods' ? (r.pods != null ? String(r.pods) : '—') : v != null ? `${Math.round(v)}%` : '—'
              const hot = metric !== 'pods' && isHot(v)
              const status = r.ready ? t('nodesOverview.widgets.ready') : t('nodesOverview.widgets.notReady')
              return (
                <li key={r.name}>
                  <Tooltip
                    mouseEnterDelay={0.25}
                    title={
                      <div className="ml-node-map__tip">
                        <strong>{r.name}</strong>
                        <span>
                          {status}
                          {r.roles ? ` · ${r.roles}` : ''}
                        </span>
                        <span>
                          {t('nodesOverview.charts.cpuShort')} {percentText(r.cpu)} · {t('nodesOverview.charts.memoryShort')}{' '}
                          {percentText(r.memory)} · {t('nodesOverview.charts.diskShort')} {percentText(r.disk)}
                        </span>
                        {r.pods != null ? <span>{t('nodesOverview.widgets.podsCount', { count: r.pods })}</span> : null}
                      </div>
                    }
                  >
                    <button
                      type="button"
                      className={`ml-node-map__tile${hot ? ' is-hot' : ''}${r.ready ? '' : ' is-down'}${v == null ? ' is-nodata' : ''}`}
                      style={{ '--p': v != null ? Math.round(Math.min(100, v)) : 0 } as React.CSSProperties}
                      onClick={() => onOpenNode(r.name)}
                      aria-label={`${r.name}: ${shown}, ${status}`}
                    >
                      <span className="ml-node-map__name">{shortNodeName(r.name)}</span>
                      <span className="ml-node-map__value">{shown}</span>
                      {r.ready ? null : <span className="ml-node-map__flag">{t('nodesOverview.widgets.notReady')}</span>}
                    </button>
                  </Tooltip>
                </li>
              )
            })}
          </ul>
          <div className="ml-node-map__scale" aria-hidden>
            <span>{metric === 'pods' ? '0' : '0%'}</span>
            <span className={`ml-node-map__gradient ml-node-map__gradient--${metric}`} />
            <span>{metric === 'pods' ? t('nodesOverview.widgets.mostPods') : '100%'}</span>
          </div>
        </>
      )}
    </Widget>
  )
}

/* ── Utilization by node ──────────────────────────────────────────────────────── */

type SortKey = 'cpu' | 'memory' | 'disk' | 'name'
const SORT_KEYS = ['cpu', 'memory', 'disk', 'name'] as const

function UsageBar({
  kind,
  label,
  value,
  detail
}: {
  kind: 'cpu' | 'memory' | 'disk'
  /** Column name for screen readers: the header row is visual only. */
  label: string
  value?: number
  detail?: string
}): React.JSX.Element {
  return (
    <span className={`ml-util__metric ml-util__metric--${kind}${isHot(value) ? ' is-hot' : ''}`} title={detail}>
      <span className="ml-sr-only">{label}</span>
      <span className="ml-util__track" aria-hidden>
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
  loading,
  onOpenNode
}: {
  shell: WidgetShell
  rows: NodeUsage[]
  /** The node list has not arrived yet. */
  loading?: boolean
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [sort, setSort] = useState<SortKey>('cpu')
  const sorted = useMemo(() => {
    const list = [...rows]
    if (sort === 'name') return list.sort((a, b) => a.name.localeCompare(b.name))
    return list.sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || a.name.localeCompare(b.name))
  }, [rows, sort])
  const hasMetrics = rows.some((r) => r.cpu != null || r.memory != null || r.disk != null)
  const labels = {
    cpu: t('nodesOverview.charts.cpuShort'),
    memory: t('nodesOverview.charts.memoryShort'),
    disk: t('nodesOverview.charts.diskShort')
  }

  return (
    <Widget
      {...shell}
      hint={t('nodesOverview.widgets.utilHint', { percent: HOT_PERCENT })}
      extra={
        <Segmented<SortKey>
          size="small"
          aria-label={t('nodesOverview.widgets.sortBy')}
          value={sort}
          onChange={setSort}
          options={SORT_KEYS.map((value) => ({ value, label: t(`nodesOverview.widgets.sort.${value}`) }))}
        />
      }
      flush
    >
      {rows.length === 0 ? (
        loading ? (
          <WidgetSkeleton blocks={[32, 32, 32]} />
        ) : (
          <WidgetEmpty>{t('nodesOverview.emptyTitle')}</WidgetEmpty>
        )
      ) : !hasMetrics ? (
        <WidgetEmpty>{t('nodesOverview.charts.noMetrics')}</WidgetEmpty>
      ) : (
        <div className="ml-util">
          <div className="ml-util__row ml-util__row--head" aria-hidden>
            <span>{t('nodesOverview.widgets.node')}</span>
            <span>{labels.cpu}</span>
            <span>{labels.memory}</span>
            <span>{labels.disk}</span>
          </div>
          <div className="ml-util__body">
            {sorted.map((r) => (
              <button key={r.name} type="button" className="ml-util__row" onClick={() => onOpenNode(r.name)}>
                <span className="ml-util__name">
                  <span className={`ml-util__dot${r.ready ? '' : ' is-bad'}`} aria-hidden />
                  <span className="ml-util__label" title={r.name}>
                    {r.name}
                  </span>
                  {/* Ready is the norm and stays quiet; a node that is not ready says so in words. */}
                  {r.ready ? (
                    <span className="ml-sr-only">{t('nodesOverview.widgets.ready')}</span>
                  ) : (
                    <span className="ml-util__flag">{t('nodesOverview.widgets.notReady')}</span>
                  )}
                </span>
                <UsageBar
                  kind="cpu"
                  label={labels.cpu}
                  value={r.cpu}
                  detail={r.cpuUsed != null ? `${formatCores(r.cpuUsed)} / ${formatCores(r.cpuCap)}` : undefined}
                />
                <UsageBar
                  kind="memory"
                  label={labels.memory}
                  value={r.memory}
                  detail={r.memUsed != null ? `${formatBytes(r.memUsed)} / ${formatBytes(r.memCap)}` : undefined}
                />
                <UsageBar kind="disk" label={labels.disk} value={r.disk} />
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
  const { t, i18n } = useTranslation()
  const parts = [
    { key: 'running', value: summary.runningPods, label: t('nodesOverview.charts.running') },
    { key: 'pending', value: summary.pendingPods, label: t('nodesOverview.charts.pending') },
    { key: 'failed', value: summary.failedPods, label: t('nodesOverview.charts.failed') }
  ] as const
  const total = parts.reduce((sum, p) => sum + p.value, 0)
  // Without a reported capacity the share is unknown, not 0%.
  const capacityPct = summary.podCapacity > 0 ? Math.min(100, (total / summary.podCapacity) * 100) : undefined
  const r = 38
  const c = 2 * Math.PI * r
  let offset = 0

  return (
    <Widget {...shell} stat={t('nodesOverview.charts.podsOfCapacity', { count: total, capacity: summary.podCapacity })}>
      <div className="ml-donut">
        <button type="button" className="ml-donut__chart" onClick={onOpenPods} title={t('nodesOverview.charts.clickPods')}>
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
            <small>{t('nodesOverview.health.pods').toLocaleLowerCase(i18n.language)}</small>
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
        <span className="ml-donut__capacity-track" aria-hidden>
          <span style={{ width: `${capacityPct ?? 0}%` }} />
        </span>
        <strong>{capacityPct != null ? `${Math.round(capacityPct)}%` : '—'}</strong>
      </div>
    </Widget>
  )
}

/* ── Top consumers ────────────────────────────────────────────────────────────── */

type ConsumerTab = 'cpu' | 'memory' | 'pods' | 'restarts'
const CONSUMER_TABS = ['cpu', 'memory', 'pods', 'restarts'] as const

export function TopConsumersWidget({
  shell,
  lists,
  podsState,
  onOpenNode
}: {
  shell: WidgetShell
  lists: Record<ConsumerTab, TopConsumerEntry[]>
  /** Whether the pod list behind the Pods and Restarts tabs has loaded. */
  podsState: LoadState
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [tab, setTab] = useState<ConsumerTab>('cpu')
  const entries = lists[tab]
  const fromPods = tab === 'pods' || tab === 'restarts'
  const maxAmount = Math.max(0, ...entries.map((e) => e.amount ?? 0))
  const barOf = (e: TopConsumerEntry): number =>
    e.percent !== undefined ? Math.min(100, e.percent) : e.amount !== undefined && maxAmount > 0 ? (e.amount / maxAmount) * 100 : 0
  const valueOf = (e: TopConsumerEntry): string =>
    tab === 'pods' && e.amount !== undefined
      ? t('nodesOverview.widgets.podsCount', { count: e.amount })
      : tab === 'restarts' && e.amount !== undefined
        ? t('nodesOverview.widgets.restartsCount', { count: e.amount })
        : e.value

  return (
    <Widget
      {...shell}
      extra={
        <Segmented<ConsumerTab>
          size="small"
          aria-label={t('nodesOverview.widgets.rankBy')}
          value={tab}
          onChange={setTab}
          options={CONSUMER_TABS.map((value) => ({ value, label: t(`nodesOverview.widgets.consumer.${value}`) }))}
        />
      }
    >
      {fromPods && podsState === 'loading' ? (
        <WidgetSkeleton blocks={[32, 32, 32]} />
      ) : fromPods && podsState === 'unavailable' ? (
        <WidgetEmpty>{t('nodesOverview.states.podsUnavailable')}</WidgetEmpty>
      ) : entries.length === 0 ? (
        <WidgetEmpty>{t(`nodesOverview.widgets.consumerEmpty.${tab}`)}</WidgetEmpty>
      ) : (
        <ol className={`ml-top-list ml-top-list--${tab}`}>
          {entries.map((entry, i) => (
            <li key={entry.name}>
              <button type="button" onClick={() => entry.targetNode && onOpenNode(entry.targetNode)} disabled={!entry.targetNode}>
                <span className="ml-top-list__rank">{i + 1}</span>
                <span className="ml-top-list__name" title={entry.name}>
                  {entry.name}
                </span>
                <span className="ml-top-list__value">{valueOf(entry)}</span>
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
  loading,
  onOpenNode
}: {
  shell: WidgetShell
  insights: NodeInsight[]
  /** The node list has not arrived yet. */
  loading?: boolean
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const valueOf = (insight: NodeInsight): string =>
    insight.id === 'notReady' ? String(insight.count ?? 0) : (insight.node ?? t('nodesOverview.insights.none'))
  const detailOf = (insight: NodeInsight): string | undefined => {
    if (insight.id === 'notReady') return insight.names?.length ? insight.names.join(', ') : t('nodesOverview.insights.allReady')
    if (insight.id === 'restarts') {
      return insight.node ? t('nodesOverview.widgets.restartsCount', { count: insight.count ?? 0 }) : t('nodesOverview.insights.noRestarts')
    }
    return insight.amount
  }

  return (
    <Widget {...shell}>
      {insights.length === 0 ? (
        loading ? (
          <WidgetSkeleton blocks={[56, 56]} />
        ) : (
          <WidgetEmpty>{t('nodesOverview.emptyTitle')}</WidgetEmpty>
        )
      ) : (
        <div className="ml-insights">
          {insights.map((insight) => {
            const detail = detailOf(insight)
            const cls = `ml-insights__item ml-insights__item--${insight.tone}`
            const body = (
              <>
                <span className="ml-insights__label">{t(`nodesOverview.insights.${insight.id}`)}</span>
                <span className="ml-insights__value">{valueOf(insight)}</span>
                {detail ? <span className="ml-insights__detail">{detail}</span> : null}
              </>
            )
            const target = insight.targetNode
            return target ? (
              <button key={insight.id} type="button" className={cls} title={detail} onClick={() => onOpenNode(target)}>
                {body}
              </button>
            ) : (
              <div key={insight.id} className={cls} title={detail}>
                {body}
              </div>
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
  loading,
  onOpenNode
}: {
  shell: WidgetShell
  nodes: ResourceListItem[]
  keyOf: (node: ResourceListItem) => string
  chip: { label: string; tone: 'good' | 'warn' | 'bad' }
  /** The node list has not arrived yet. */
  loading?: boolean
  onOpenNode: (name: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const rows = useMemo(() => {
    const map = new Map<string, ResourceListItem[]>()
    for (const n of nodes) {
      const k = keyOf(n)
      map.set(k, [...(map.get(k) ?? []), n])
    }
    return [...map.entries()]
      .map(([label, list]) => ({ label, list }))
      .sort((a, b) => b.list.length - a.list.length || a.label.localeCompare(b.label))
  }, [nodes, keyOf])

  return (
    <Widget
      {...shell}
      stat={rows.length === 0 ? undefined : <span className={`ml-widget-chip ml-widget-chip--${chip.tone}`}>{chip.label}</span>}
    >
      {rows.length === 0 ? (
        loading ? (
          <WidgetSkeleton blocks={[8, 24, 24]} />
        ) : (
          <WidgetEmpty>{t('nodesOverview.emptyTitle')}</WidgetEmpty>
        )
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
                  <span className="ml-share__label" title={row.label}>
                    {row.label}
                  </span>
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

export interface WorkloadCount {
  key: string
  label: string
  /** The count, or why there is none: a list that is loading or failed is not zero. */
  value: number | undefined
  state: LoadState
  tone?: 'warn'
  onClick: () => void
}

export function WorkloadCountsWidget({ shell, items }: { shell: WidgetShell; items: WorkloadCount[] }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Widget {...shell}>
      <div className="ml-counts">
        {items.map((item) => {
          const ready = item.state === 'ready' && item.value !== undefined
          return (
            <button
              key={item.key}
              type="button"
              className={`ml-counts__item${ready && item.tone ? ` is-${item.tone}` : ''}`}
              onClick={item.onClick}
              title={item.state === 'unavailable' ? t('nodesOverview.states.countUnavailable') : undefined}
              aria-busy={item.state === 'loading' || undefined}
            >
              <span className="ml-counts__label">{item.label}</span>
              {ready ? (
                <strong className="ml-counts__value">{item.value}</strong>
              ) : item.state === 'loading' ? (
                <span className="ml-counts__value ml-counts__value--pending">
                  <span className="ml-skeleton-row" aria-hidden />
                  <span className="ml-sr-only">{t('dashboard.loading')}</span>
                </span>
              ) : (
                <span className="ml-counts__value ml-counts__value--none">
                  <span aria-hidden>—</span>
                  <span className="ml-sr-only">{t('nodesOverview.states.countUnavailable')}</span>
                </span>
              )}
            </button>
          )
        })}
      </div>
    </Widget>
  )
}
