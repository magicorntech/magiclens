import { useMemo } from 'react'
import { EChart } from './EChart'
import type { ChartOption } from './echarts'
import { categoryAxis, tooltipBase, tooltipRow, tooltipTitle, useChartTheme, valueAxis } from './chartTheme'

export interface BarRow {
  label: string
  value: number
  /** Override for one bar (a status tone); otherwise the chart's single series color. */
  color?: string
  /** Tooltip title when the axis label is shortened. */
  title?: string
}

interface BarRowsProps {
  rows: BarRow[]
  /** What the value is ("CPU", "Pods"); shown in the tooltip. */
  seriesName: string
  ariaLabel: string
  format?: (value: number) => string
  /** Fixed scale end, e.g. 100 for percentages. */
  max?: number
  /** Horizontal bars (labels on the left) suit long names; vertical suits a few short categories. */
  orientation?: 'horizontal' | 'vertical'
  /** Theme series slot for the bars (0-based). */
  slot?: number
  height?: number
}

/** One-series bar chart in theme colors: the common "value per thing" chart. */
export function BarRows({
  rows,
  seriesName,
  ariaLabel,
  format = (v) => String(v),
  max,
  orientation = 'horizontal',
  slot = 0,
  height
}: BarRowsProps): React.JSX.Element {
  const theme = useChartTheme()
  const horizontal = orientation === 'horizontal'
  const option = useMemo<ChartOption>(() => {
    // Category axes draw bottom-up; reverse so the first row is on top.
    const ordered = horizontal ? [...rows].reverse() : rows
    const base = theme.series[slot % theme.series.length]
    const values = { ...valueAxis(theme), min: 0, max, axisLabel: { ...valueAxis(theme).axisLabel, formatter: (v: number) => format(v) } }
    const categories = {
      ...categoryAxis(theme),
      data: ordered.map((r) => r.label),
      axisLabel: { ...categoryAxis(theme).axisLabel, color: theme.text, interval: 0, ...(horizontal ? {} : { hideOverlap: true }) }
    }
    return {
      aria: { enabled: true },
      grid: { left: 4, right: 16, top: 8, bottom: 4, containLabel: true },
      tooltip: {
        ...tooltipBase(theme),
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: theme.grid, opacity: 0.45 } },
        formatter: (params: unknown) => {
          const p = (Array.isArray(params) ? params[0] : params) as { dataIndex: number; color: string } | undefined
          const row = p ? ordered[p.dataIndex] : undefined
          if (!row) return ''
          return (
            tooltipTitle(row.title ?? row.label) +
            tooltipRow(row.color ?? base, seriesName, format(row.value))
          )
        }
      },
      xAxis: horizontal ? values : categories,
      yAxis: horizontal ? categories : values,
      series: [
        {
          type: 'bar',
          name: seriesName,
          barMaxWidth: horizontal ? 12 : 22,
          data: ordered.map((r) => ({ value: r.value, itemStyle: { color: r.color ?? base } })),
          itemStyle: {
            borderRadius: (horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]) as [number, number, number, number]
          }
        }
      ]
    }
  }, [rows, seriesName, format, max, horizontal, slot, theme])

  return (
    <EChart
      option={option}
      height={height ?? (horizontal ? Math.max(96, rows.length * 24 + 32) : 140)}
      ariaLabel={ariaLabel}
    />
  )
}
