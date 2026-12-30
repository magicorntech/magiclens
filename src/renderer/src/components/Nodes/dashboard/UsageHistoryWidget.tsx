import { useId, useMemo, useRef, useState } from 'react'
import { Segmented } from 'antd'
import { useTranslation } from 'react-i18next'
import { AlertTriangle } from 'lucide-react'
import { Icon } from '../../ui/Icon'
import { EChart } from '../../ui/chart/EChart'
import { useChartTheme, type ChartTheme } from '../../ui/chart/chartTheme'
import { Widget, WidgetEmpty, WidgetError, WidgetSkeleton, type WidgetShell } from '../../Dashboard/Widget'
import { isHot, HOT_PERCENT } from '../nodeThresholds'
import {
  THRESHOLD_SERIES_ID,
  assignSeriesSlots,
  buildHistoryOption,
  historyLines,
  latestPeak,
  pickHistoryNodes,
  type HistoryLine
} from './historyChart'
import { useUsageHistory, type HistoryRange, type NodeUsage } from './useNodeFleet'

const RANGES = ['1h', '6h', '24h'] as const
/** Height of one plot before its card is stretched; the skeleton reserves the same. */
const PLOT_HEIGHT = 220

function HistoryPlot({
  theme,
  lines,
  range,
  title,
  emptyText,
  group,
  active,
  onActive,
  onOpen
}: {
  theme: ChartTheme
  lines: HistoryLine[]
  range: HistoryRange
  title: string
  emptyText: string
  group: string
  active: string | null
  onActive: (node: string | null) => void
  onOpen: (node: string) => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const thresholdLabel = t('nodesOverview.widgets.threshold', { percent: HOT_PERCENT })
  const option = useMemo(
    () => buildHistoryOption({ theme, lines, range, locale, thresholdLabel }),
    [theme, lines, range, locale, thresholdLabel]
  )
  const peak = latestPeak(lines)
  const hot = isHot(peak)

  return (
    <div className="ml-usage-history__chart">
      <div className="ml-usage-history__head">
        <span className="ml-usage-history__title">{title}</span>
        {peak != null ? (
          <span className={`ml-usage-history__peak${hot ? ' is-hot' : ''}`}>
            {hot ? <Icon icon={AlertTriangle} variant="micro" /> : null}
            {t('nodesOverview.widgets.peakNow', { value: Math.round(peak) })}
          </span>
        ) : null}
      </div>
      {lines.length === 0 ? (
        <p className="ml-usage-history__nodata">{emptyText}</p>
      ) : (
        <div className="ml-usage-history__plot">
          <EChart
            option={option}
            height="fill"
            group={group}
            highlightSeriesId={active}
            onHoverSeries={onActive}
            ariaLabel={t('nodesOverview.widgets.historyAria', {
              title,
              range: t(`nodesOverview.charts.range${range}`),
              count: lines.length,
              value: Math.round(peak ?? 0)
            })}
            onClick={(event) => {
              if (typeof event.seriesId === 'string' && event.seriesId !== THRESHOLD_SERIES_ID) onOpen(event.seriesId)
            }}
          />
        </div>
      )}
    </div>
  )
}

/**
 * CPU and memory of the busiest nodes over time: two charts on one 0–100 % scale, one legend for
 * both. A node has the same color in both charts and keeps it while it stays on them.
 */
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
  const group = useId()
  const [range, setRange] = useState<HistoryRange>('1h')
  const [active, setActive] = useState<string | null>(null)
  const history = useUsageHistory(clusterId, isActive, range)

  const picked = useMemo(() => pickHistoryNodes(rows, history.cpu, history.memory), [rows, history.cpu, history.memory])
  // Live usage changes on every poll but the set of drawn nodes rarely does: key the colors on it.
  const pickedKey = picked.names.join('\n')
  const lastSlots = useRef<{ clusterId: string; slots: Map<string, number> }>({ clusterId, slots: new Map() })
  const slots = useMemo(() => {
    const previous = lastSlots.current.clusterId === clusterId ? lastSlots.current.slots : new Map<string, number>()
    const next = assignSeriesSlots(pickedKey ? pickedKey.split('\n') : [], previous, theme.series.length)
    lastSlots.current = { clusterId, slots: next }
    return next
  }, [clusterId, pickedKey, theme.series.length])

  const cpuLines = useMemo(() => historyLines(history.cpu, slots, theme.series), [history.cpu, slots, theme.series])
  const memoryLines = useMemo(() => historyLines(history.memory, slots, theme.series), [history.memory, slots, theme.series])
  const legend = useMemo(() => {
    const byNode = new Map<string, HistoryLine>()
    for (const line of [...cpuLines, ...memoryLines]) if (!byNode.has(line.node)) byNode.set(line.node, line)
    return [...byNode.values()].sort((a, b) => a.node.localeCompare(b.node))
  }, [cpuLines, memoryLines])

  const { status } = history
  const truncated = status === 'ready' && picked.total > picked.names.length

  return (
    <Widget
      {...shell}
      hint={status === 'unavailable' ? undefined : t('nodesOverview.charts.historyHint')}
      busy={history.updating}
      stat={
        truncated ? (
          <span
            title={t('nodesOverview.widgets.historyTopHint', {
              count: picked.names.length,
              rest: picked.total - picked.names.length
            })}
          >
            {t('nodesOverview.widgets.historyTop', { count: picked.names.length, total: picked.total })}
          </span>
        ) : undefined
      }
      extra={
        // No Prometheus: no range has data, so there is nothing to switch.
        status === 'unavailable' ? undefined : (
          <Segmented<HistoryRange>
            size="small"
            aria-label={t('nodesOverview.charts.historyRange')}
            value={range}
            onChange={setRange}
            options={RANGES.map((value) => ({ value, label: t(`nodesOverview.charts.range${value}`) }))}
          />
        )
      }
    >
      {status === 'loading' ? (
        <WidgetSkeleton columns blocks={[PLOT_HEIGHT + 56, PLOT_HEIGHT + 56]} />
      ) : status === 'error' ? (
        <WidgetError message={t('nodesOverview.states.historyError')} detail={history.error} onRetry={history.retry} />
      ) : status === 'unavailable' ? (
        <WidgetEmpty>{t('nodesOverview.widgets.historyMissing')}</WidgetEmpty>
      ) : status === 'empty' ? (
        <WidgetEmpty>
          {t('nodesOverview.states.historyEmpty', { range: t(`nodesOverview.charts.range${range}`) })}
        </WidgetEmpty>
      ) : (
        <div className={`ml-usage-history${history.updating ? ' is-updating' : ''}`}>
          {legend.length > 0 ? (
            <ul className="ml-usage-history__legend" aria-label={t('nodesOverview.widgets.historyLegend')}>
              {legend.map((item) => (
                <li key={item.node}>
                  <button
                    type="button"
                    className={`ml-usage-history__key${active === item.node ? ' is-active' : ''}`}
                    title={item.node}
                    aria-label={t('nodesOverview.widgets.openNode', { name: item.label })}
                    onClick={() => onOpenNode(item.node)}
                    onMouseEnter={() => setActive(item.node)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(item.node)}
                    onBlur={() => setActive(null)}
                  >
                    <span className="ml-usage-history__key-mark" style={{ background: item.color }} aria-hidden />
                    <span className="ml-usage-history__key-name">{item.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="ml-usage-history__charts">
            <HistoryPlot
              theme={theme}
              lines={cpuLines}
              range={range}
              title={t('nodesOverview.widgets.cpuHistoryTitle')}
              emptyText={t('nodesOverview.states.cpuHistoryEmpty')}
              group={group}
              active={active}
              onActive={setActive}
              onOpen={onOpenNode}
            />
            <HistoryPlot
              theme={theme}
              lines={memoryLines}
              range={range}
              title={t('nodesOverview.widgets.memoryHistoryTitle')}
              emptyText={t('nodesOverview.states.memoryHistoryEmpty')}
              group={group}
              active={active}
              onActive={setActive}
              onOpen={onOpenNode}
            />
          </div>
        </div>
      )}
    </Widget>
  )
}
