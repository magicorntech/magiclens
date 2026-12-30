import type { ChartOption } from '../../ui/chart/echarts'
import {
  crosshair,
  thresholdLine,
  timeAxis,
  tooltipBase,
  tooltipRow,
  tooltipTitle,
  valueAxis,
  type ChartTheme
} from '../../ui/chart/chartTheme'
import { matchNodeName } from '../nodeNameMatch'
import { HOT_PERCENT, MAX_HISTORY_LINES } from '../nodeThresholds'
import { shortNodeName, type HistoryRange, type HistorySeries, type NodeUsage } from './useNodeFleet'

/*
 * The data behind "Usage over time": which nodes get a line, which color each keeps, and the
 * ECharts option for one metric. Kept free of React so every decision here can be tested.
 */

/** Series id of the threshold marker; never a node name (those cannot hold a space). */
export const THRESHOLD_SERIES_ID = 'threshold marker'

export interface HistoryLine {
  /** Kubernetes node name: the series id, and what a click opens. */
  node: string
  /** Short name for legend and tooltip. */
  label: string
  color: string
  points: Array<[number, number]>
}

export function seriesPeak(series: HistorySeries): number {
  return series.points.reduce((top, point) => Math.max(top, point[1]), 0)
}

/** Highest latest value across the lines: "the busiest node is at N% now". */
export function latestPeak(lines: Array<Pick<HistoryLine, 'points'>>): number | undefined {
  let top: number | undefined
  for (const line of lines) {
    const last = line.points[line.points.length - 1]?.[1]
    if (last !== undefined && (top === undefined || last > top)) top = last
  }
  return top
}

/**
 * The nodes the charts draw, and out of how many. The busiest by live CPU or memory get a line;
 * without live metrics, the busiest over the range do.
 */
export function pickHistoryNodes(
  rows: NodeUsage[],
  cpu: HistorySeries[],
  memory: HistorySeries[],
  limit = MAX_HISTORY_LINES
): { names: string[]; total: number } {
  const busy = (row: NodeUsage): number => Math.max(row.cpu ?? 0, row.memory ?? 0)
  const live = rows.filter((row) => row.cpu != null || row.memory != null)
  if (live.length) {
    const names = [...live]
      .sort((a, b) => busy(b) - busy(a) || a.name.localeCompare(b.name))
      .slice(0, limit)
      .map((row) => row.name)
    return { names, total: rows.length }
  }
  const peaks = new Map<string, number>()
  for (const series of [...cpu, ...memory]) peaks.set(series.name, Math.max(peaks.get(series.name) ?? 0, seriesPeak(series)))
  const names = [...peaks.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name]) => name)
  return { names, total: peaks.size }
}

/**
 * Series slot per node. A node keeps the slot it had while it stays on the chart, so its color
 * does not change when another node enters or leaves the busiest set; newcomers take the free
 * slots in name order.
 */
export function assignSeriesSlots(
  names: readonly string[],
  previous: ReadonlyMap<string, number>,
  slotCount: number
): Map<string, number> {
  const slots = new Map<string, number>()
  if (slotCount <= 0) return slots
  const taken = new Set<number>()
  for (const name of names) {
    const kept = previous.get(name)
    if (kept !== undefined && kept < slotCount && !taken.has(kept)) {
      slots.set(name, kept)
      taken.add(kept)
    }
  }
  const free = Array.from({ length: slotCount }, (_, slot) => slot).filter((slot) => !taken.has(slot))
  // More nodes than slots only happens if a caller raises the line limit past the palette.
  let overflow = 0
  for (const name of [...new Set(names)].sort((a, b) => a.localeCompare(b))) {
    if (slots.has(name)) continue
    slots.set(name, free.shift() ?? overflow++ % slotCount)
  }
  return slots
}

/** Short names for the picked nodes; two nodes that shorten to the same text keep their full names. */
export function nodeLabels(names: readonly string[]): Map<string, string> {
  const count = new Map<string, number>()
  for (const name of names) count.set(shortNodeName(name), (count.get(shortNodeName(name)) ?? 0) + 1)
  return new Map(names.map((name) => [name, count.get(shortNodeName(name)) === 1 ? shortNodeName(name) : name]))
}

/** One line per picked node that has history, in name order (stable legend and paint order). */
export function historyLines(
  series: HistorySeries[],
  slots: ReadonlyMap<string, number>,
  palette: readonly string[]
): HistoryLine[] {
  const labels = nodeLabels([...slots.keys()])
  const lines: HistoryLine[] = []
  const seen = new Set<string>()
  for (const entry of series) {
    const node = matchNodeName(entry.name, slots.keys())
    // One line per node: ECharts rejects two series with the same id (the whole view crashed).
    if (node === undefined || seen.has(node)) continue
    seen.add(node)
    lines.push({
      node,
      label: labels.get(node) ?? node,
      color: palette[(slots.get(node) ?? 0) % palette.length],
      points: entry.points
    })
  }
  return lines.sort((a, b) => a.node.localeCompare(b.node))
}

function sameLocalDay(a: number, b: number): boolean {
  const [da, db] = [new Date(a), new Date(b)]
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate()
}

/** A time alone is ambiguous once the lines cross midnight, which the 24 h range always does. */
export function historyNeedsDate(range: HistoryRange, lines: Array<Pick<HistoryLine, 'points'>>): boolean {
  if (range === '24h') return true
  let first = Infinity
  let last = -Infinity
  for (const line of lines) {
    if (!line.points.length) continue
    first = Math.min(first, line.points[0][0])
    last = Math.max(last, line.points[line.points.length - 1][0])
  }
  return Number.isFinite(first) && Number.isFinite(last) && !sameLocalDay(first, last)
}

/** Tooltip heading: 24-hour time in the app's language, with the day when it matters. */
export function historyTimeLabel(timestamp: number, withDate: boolean, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    ...(withDate ? { day: 'numeric', month: 'short' } : {}),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(timestamp)
}

/** Axis tick: the time, or the day on the tick that falls on midnight. */
export function historyAxisLabel(timestamp: number, locale: string): string {
  const date = new Date(timestamp)
  if (date.getHours() === 0 && date.getMinutes() === 0) {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(date)
  }
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date)
}

/** Fill under the lines: readable for a few nodes, a faint wash once many overlap. */
export function areaOpacityFor(theme: Pick<ChartTheme, 'areaOpacity'>, lineCount: number): number {
  return lineCount <= 3 ? theme.areaOpacity : Math.round((theme.areaOpacity / 3) * 100) / 100
}

interface TooltipParam {
  color: string
  seriesName: string
  value?: [number, number]
}

/**
 * One metric's chart. The value axis is always 0–100 % so the CPU and memory charts read on the
 * same scale and the threshold sits at the same height in both.
 */
export function buildHistoryOption(input: {
  theme: ChartTheme
  lines: HistoryLine[]
  range: HistoryRange
  locale: string
  /** Text on the threshold line, e.g. "85% threshold". */
  thresholdLabel: string
}): ChartOption {
  const { theme, lines, range, locale, thresholdLabel } = input
  const withDate = historyNeedsDate(range, lines)
  const axis = valueAxis(theme)
  const time = timeAxis(theme)
  const areaOpacity = areaOpacityFor(theme, lines.length)
  return {
    grid: { left: 4, right: 12, top: 12, bottom: 4, containLabel: true },
    tooltip: {
      ...tooltipBase(theme),
      trigger: 'axis',
      axisPointer: crosshair(theme),
      formatter: (params: unknown) => {
        const rows = ((Array.isArray(params) ? params : [params]) as TooltipParam[]).filter(
          (row): row is Required<TooltipParam> => Array.isArray(row?.value)
        )
        if (!rows.length) return ''
        return (
          tooltipTitle(historyTimeLabel(rows[0].value[0], withDate, locale)) +
          [...rows]
            .sort((a, b) => b.value[1] - a.value[1])
            .map((row) => tooltipRow(row.color, row.seriesName, `${row.value[1].toFixed(1)}%`))
            .join('')
        )
      }
    },
    xAxis: { ...time, axisLabel: { ...time.axisLabel, formatter: (value: number) => historyAxisLabel(value, locale) } },
    yAxis: { ...axis, min: 0, max: 100, interval: 25, axisLabel: { ...axis.axisLabel, formatter: '{value}%' } },
    series: [
      ...lines.map((line) => ({
        type: 'line' as const,
        id: line.node,
        name: line.label,
        data: line.points,
        color: line.color,
        showSymbol: false,
        symbolSize: 6,
        lineStyle: { width: 1.5 },
        areaStyle: { opacity: areaOpacity },
        emphasis: { focus: 'series' as const, lineStyle: { width: 2 } },
        // The whole line answers hover and click, not only the point under the crosshair.
        triggerEvent: 'line' as const
      })),
      {
        type: 'line' as const,
        id: THRESHOLD_SERIES_ID,
        name: thresholdLabel,
        data: [],
        silent: true,
        markLine: thresholdLine(theme, HOT_PERCENT, thresholdLabel)
      }
    ]
  }
}
