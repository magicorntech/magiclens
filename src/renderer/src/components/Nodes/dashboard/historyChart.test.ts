import { describe, expect, it } from 'vitest'
import { THEME_PRESETS } from '../../../theme/presets'
import { chartThemeFromTokens } from '../../ui/chart/chartTheme'
import { HOT_PERCENT, MAX_HISTORY_LINES } from '../nodeThresholds'
import {
  THRESHOLD_SERIES_ID,
  areaOpacityFor,
  assignSeriesSlots,
  buildHistoryOption,
  historyLines,
  historyNeedsDate,
  historyTimeLabel,
  latestPeak,
  nodeLabels,
  pickHistoryNodes
} from './historyChart'
import type { HistorySeries, NodeUsage } from './useNodeFleet'

const theme = chartThemeFromTokens(THEME_PRESETS.cloud)

function row(name: string, cpu?: number, memory?: number, disk?: number): NodeUsage {
  return { name, ready: true, roles: '', cpu, memory, disk, cpuCap: 4, memCap: 8 }
}

function series(name: string, values: number[], start = Date.UTC(2026, 0, 5, 10)): HistorySeries {
  return { name, points: values.map((v, i) => [start + i * 60_000, v]) }
}

describe('pickHistoryNodes', () => {
  it('draws the busiest nodes by live CPU or memory and reports the fleet size', () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(`n${String(i).padStart(2, '0')}`, i * 5, 1))
    const picked = pickHistoryNodes(rows, [], [])
    expect(picked.total).toBe(12)
    expect(picked.names).toHaveLength(MAX_HISTORY_LINES)
    expect(picked.names[0]).toBe('n11')
    expect(picked.names).not.toContain('n00')
  })

  it('does not rank a node by its disk: the charts draw CPU and memory', () => {
    const picked = pickHistoryNodes([row('disk-full', 1, 1, 99), row('busy', 60, 10)], [], [], 1)
    expect(picked.names).toEqual(['busy'])
  })

  it('falls back to the busiest series when nothing is live', () => {
    const picked = pickHistoryNodes([row('a'), row('b')], [series('x', [10, 20]), series('y', [70])], [series('x', [90])], 1)
    expect(picked).toEqual({ names: ['x'], total: 2 })
  })
})

describe('assignSeriesSlots', () => {
  it('starts in name order', () => {
    expect([...assignSeriesSlots(['c', 'a', 'b'], new Map(), 8)]).toEqual([['a', 0], ['b', 1], ['c', 2]])
  })

  it('keeps a node on its slot when the set changes, and reuses freed slots', () => {
    const first = assignSeriesSlots(['a', 'b', 'c'], new Map(), 8)
    const next = assignSeriesSlots(['b', 'c', 'aa'], first, 8)
    expect(next.get('b')).toBe(1)
    expect(next.get('c')).toBe(2)
    expect(next.get('aa')).toBe(0)
  })

  it('gives every node its own slot while there are enough', () => {
    const slots = assignSeriesSlots(['a', 'b', 'c', 'd'], new Map([['d', 0], ['a', 0]]), 4)
    expect(new Set(slots.values()).size).toBe(4)
  })
})

describe('history lines', () => {
  it('shortens names unless two nodes would look the same', () => {
    const labels = nodeLabels(['web-1.eu.internal', 'web-1.us.internal', 'db-1.eu.internal'])
    expect(labels.get('db-1.eu.internal')).toBe('db-1')
    expect(labels.get('web-1.eu.internal')).toBe('web-1.eu.internal')
  })

  it('draws one line per picked node with the node’s slot color', () => {
    const slots = new Map([['n1', 2], ['n2', 0]])
    const lines = historyLines([series('n2', [1]), series('n1', [2]), series('n1', [3]), series('other', [4])], slots, theme.series)
    expect(lines.map((l) => l.node)).toEqual(['n1', 'n2'])
    expect(lines[0].color).toBe(theme.series[2])
    expect(lines[1].color).toBe(theme.series[0])
  })

  it('reads the busiest latest value', () => {
    expect(latestPeak([series('a', [90, 10]), series('b', [5, 40])])).toBe(40)
    expect(latestPeak([])).toBeUndefined()
  })
})

describe('history time labels', () => {
  it('always dates the 24 h range, and shorter ranges only across midnight', () => {
    const sameDay = [series('a', [1, 2], new Date(2026, 0, 5, 10).getTime())]
    const overMidnight = [{ name: 'a', points: [[new Date(2026, 0, 5, 23, 30).getTime(), 1], [new Date(2026, 0, 6, 0, 30).getTime(), 2]] as Array<[number, number]> }]
    expect(historyNeedsDate('24h', sameDay)).toBe(true)
    expect(historyNeedsDate('1h', sameDay)).toBe(false)
    expect(historyNeedsDate('6h', overMidnight)).toBe(true)
  })

  it('formats 24-hour time, with the day when asked', () => {
    const at = new Date(2026, 0, 5, 14, 5).getTime()
    expect(historyTimeLabel(at, false, 'en')).toBe('14:05')
    expect(historyTimeLabel(at, true, 'en')).toContain('Jan 5')
    expect(historyTimeLabel(at, true, 'en')).toContain('14:05')
  })
})

describe('buildHistoryOption', () => {
  const lines = historyLines([series('n1', [10, 20]), series('n2', [30, 95])], new Map([['n1', 0], ['n2', 1]]), theme.series)
  const option = buildHistoryOption({ theme, lines, range: '1h', locale: 'en', thresholdLabel: '85% threshold' })
  const all = option.series as Array<Record<string, unknown>>

  it('fixes the value axis to 0–100 % so both charts compare', () => {
    expect(option.yAxis).toMatchObject({ min: 0, max: 100 })
  })

  it('has a line per node, by node id, colored from the theme with an area fill', () => {
    const nodes = all.filter((s) => s.id !== THRESHOLD_SERIES_ID)
    expect(nodes.map((s) => s.id)).toEqual(['n1', 'n2'])
    expect(nodes.map((s) => s.color)).toEqual([theme.series[0], theme.series[1]])
    expect(nodes[0].areaStyle).toEqual({ opacity: theme.areaOpacity })
  })

  it('marks the hot threshold with the warning solid and a text label', () => {
    const marker = all.find((s) => s.id === THRESHOLD_SERIES_ID) as { markLine: { data: unknown; lineStyle: { color: string }; label: { formatter: string } } }
    expect(marker.markLine.data).toEqual([{ yAxis: HOT_PERCENT }])
    expect(marker.markLine.lineStyle.color).toBe(theme.status.warning)
    expect(marker.markLine.label.formatter).toBe('85% threshold')
  })

  it('lists nodes busiest first in the tooltip and skips the threshold series', () => {
    const formatter = (option.tooltip as { formatter: (p: unknown) => string }).formatter
    const at = lines[0].points[1][0]
    const html = formatter([
      { color: 'c1', seriesName: 'n1', value: [at, 20] },
      { color: 'c2', seriesName: 'n2', value: [at, 95] },
      { color: 'c3', seriesName: '85% threshold' }
    ])
    expect(html.indexOf('n2')).toBeLessThan(html.indexOf('n1'))
    expect(html).toContain('95.0%')
    expect(html).not.toContain('threshold')
  })

  it('thins the fill once many lines overlap', () => {
    expect(areaOpacityFor(theme, 3)).toBe(theme.areaOpacity)
    expect(areaOpacityFor(theme, 8)).toBeLessThan(theme.areaOpacity)
  })
})
