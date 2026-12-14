import { memo, useState } from 'react'
import { Popover } from 'antd'
import { metricBasis, type MetricBasisKind } from '@shared/quantity'
import { type MetricsTimeRange } from '@shared/metricsTimeRange'
import { usePodMetricsRange } from '../../queries/useMetricsRange'
import { MetricsHistoryPopoverContent } from './MetricsHistoryPopoverContent'

const BASIS_SHORT: Record<MetricBasisKind, string> = { limit: 'lim', request: 'req', none: '' }

/**
 * Severity of a usage percentage. Against a limit, high means trouble (CPU throttling / OOM
 * kill). Against a request, going over 100% is ordinary bursting, so it only gets a soft cue.
 */
function severity(kind: MetricBasisKind, pct: number | null): '' | ' is-warn' | ' is-critical' | ' is-burst' {
  if (pct == null) return ''
  if (kind === 'limit') return pct >= 90 ? ' is-critical' : pct >= 75 ? ' is-warn' : ''
  return pct > 100 ? ' is-burst' : ''
}

export interface UsageRequestCellProps {
  usage?: number
  request?: number | null
  /** Pod/workload limit total; takes precedence over the request as the 100% mark. */
  limit?: number | null
  formatUsage: (n: number) => string
  formatRequest: (n: number) => string
  clusterId?: string
  namespace?: string
  podName?: string
  metric?: 'cpu' | 'memory'
  isActive?: boolean
}

function UsageRequestCellImpl({
  usage,
  request,
  limit,
  formatUsage,
  formatRequest,
  clusterId,
  namespace,
  podName,
  metric,
  isActive = false
}: UsageRequestCellProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [timeRange, setTimeRange] = useState<MetricsTimeRange>({ type: 'preset', preset: '1h' })
  if (usage == null) return <span className="ml-node-metric-cell-empty">—</span>

  const req = request != null && request > 0 ? request : null
  const lim = limit != null && limit > 0 ? limit : null
  const { kind, basis, percent } = metricBasis(usage, { request: req, limit: lim })
  const showHistory = !!clusterId && !!namespace && !!podName && !!metric

  // Plain-text breakdown on hover — a native title keeps big tables free of extra React trees.
  const breakdown = [
    `Usage: ${formatUsage(usage)}`,
    `Request: ${req != null ? formatRequest(req) : 'not set'}`,
    `Limit: ${lim != null ? formatRequest(lim) : 'not set'}`,
    kind === 'limit'
      ? `${Math.round(percent ?? 0)}% of the limit`
      : kind === 'request'
        ? `${Math.round(percent ?? 0)}% of the request (no limit — can burst)`
        : 'No request or limit — showing current usage'
  ].join('\n')

  const bar = (
    <div
      className={`ml-node-metric-cell ml-node-metric-cell--table ml-usage-cell--${kind}${severity(kind, percent)}`}
      title={showHistory ? undefined : breakdown}
      aria-label={breakdown}
    >
      {percent != null ? (
        <div className="ml-usage-cell-track" aria-hidden>
          <div className="ml-usage-cell-fill" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
        </div>
      ) : null}
      {percent != null ? (
        <span className="ml-node-metric-cell-pct">{Math.round(percent)}%</span>
      ) : null}
      <span className="ml-node-metric-cell-detail">
        {formatUsage(usage)}
        {basis != null ? ` / ${formatRequest(basis)}` : ''}
        {kind !== 'none' ? <span className="ml-usage-cell-basis"> {BASIS_SHORT[kind]}</span> : null}
      </span>
    </div>
  )

  if (!showHistory) return bar

  return (
    <Popover
      trigger="hover"
      mouseEnterDelay={0.2}
      mouseLeaveDelay={0.15}
      placement="bottomRight"
      open={open}
      onOpenChange={setOpen}
      getPopupContainer={() => document.body}
      zIndex={4000}
      classNames={{ container: 'ml-pod-metric-popover-shell' }}
      content={
        open ? (
          <>
            <pre className="ml-usage-cell-breakdown">{breakdown}</pre>
            <PodUsageHistory
              clusterId={clusterId}
              namespace={namespace}
              podName={podName}
              metric={metric}
              isActive={isActive && open}
              timeRange={timeRange}
              onTimeRangeChange={setTimeRange}
              formatValue={formatUsage}
            />
          </>
        ) : null
      }
    >
      <div className="ml-node-metric-cell-wrap" onClick={(event) => event.stopPropagation()}>
        {bar}
      </div>
    </Popover>
  )
}

/** Memoised: a pods table renders two of these per row and re-renders on every metrics poll. */
export const UsageRequestCell = memo(UsageRequestCellImpl)

function PodUsageHistory({
  clusterId,
  namespace,
  podName,
  metric,
  isActive,
  timeRange,
  onTimeRangeChange,
  formatValue
}: {
  clusterId: string
  namespace: string
  podName: string
  metric: 'cpu' | 'memory'
  isActive: boolean
  timeRange: MetricsTimeRange
  onTimeRangeChange: (range: MetricsTimeRange) => void
  formatValue: (value: number) => string
}): React.JSX.Element {
  const { data, isLoading } = usePodMetricsRange(clusterId, namespace, podName, timeRange, isActive)
  return (
    <MetricsHistoryPopoverContent
      compact
      title={metric === 'cpu' ? 'CPU' : 'Memory'}
      metric={metric}
      rangeData={data}
      isLoading={isLoading}
      timeRange={timeRange}
      onTimeRangeChange={onTimeRangeChange}
      formatValue={formatValue}
      caption={{ name: podName, namespace }}
    />
  )
}
