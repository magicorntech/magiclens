import { useMemo } from 'react'
import { Empty } from 'antd'
import dayjs from 'dayjs'
import { EChart } from '../ui/chart/EChart'
import type { ChartOption } from '../ui/chart/echarts'
import { legendBase, timeAxis, tooltipBase, tooltipRow, tooltipTitle, useChartTheme, valueAxis } from '../ui/chart/chartTheme'

export interface PodMetricsChartPoint {
  t: number
  values: Record<string, number>
}

interface PodMetricsChartProps {
  title: string
  points: PodMetricsChartPoint[]
  seriesNames: string[]
  formatValue: (value: number) => string
  /**
   * Smallest step between y-axis ticks, in the series unit. Set it to the unit's resolution
   * (1 for counts, 0.001 for cores) so the axis never prints the same rounded label twice.
   */
  minInterval?: number
  /** Plot height in px. */
  height?: number
}

/** Live pod/container usage: one line per series in fixed theme order, a light area under one series. */
export function PodMetricsChart({
  title,
  points,
  seriesNames,
  formatValue,
  minInterval,
  height = 180
}: PodMetricsChartProps): React.JSX.Element {
  const theme = useChartTheme()
  const option = useMemo<ChartOption>(() => {
    const single = seriesNames.length === 1
    return {
      aria: { enabled: true },
      grid: { left: 4, right: 12, top: single ? 10 : 30, bottom: 4, containLabel: true },
      legend: single ? { show: false } : { ...legendBase(theme), type: 'scroll' },
      tooltip: {
        ...tooltipBase(theme),
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: theme.axis, width: 1 } },
        formatter: (params: unknown) => {
          const rows = (Array.isArray(params) ? params : [params]) as Array<{
            color: string
            seriesName: string
            value: [number, number | null]
          }>
          if (!rows.length) return ''
          return (
            tooltipTitle(dayjs(rows[0].value[0]).format('HH:mm:ss')) +
            rows
              .filter((r) => r.value[1] != null)
              .map((r) => tooltipRow(r.color, r.seriesName, formatValue(Number(r.value[1]))))
              .join('')
          )
        }
      },
      xAxis: {
        ...timeAxis(theme),
        axisLabel: { ...timeAxis(theme).axisLabel, formatter: (v: number) => dayjs(v).format('HH:mm:ss') }
      },
      yAxis: {
        ...valueAxis(theme),
        min: 0,
        minInterval,
        splitNumber: 4,
        axisLabel: { ...valueAxis(theme).axisLabel, formatter: (v: number) => formatValue(v) }
      },
      series: seriesNames.map((name, i) => ({
        type: 'line' as const,
        name,
        color: theme.series[i % theme.series.length],
        data: points.map((p) => [p.t, p.values[name] ?? null] as [number, number | null]),
        showSymbol: false,
        connectNulls: true,
        lineStyle: { width: 2 },
        areaStyle: single ? { opacity: 0.12 } : undefined,
        emphasis: { focus: 'series' as const }
      }))
    }
  }, [points, seriesNames, formatValue, minInterval, theme])

  return (
    <section className="ml-pod-metrics-chart-block">
      {title ? <h4 className="ml-pod-metrics-chart-block__title">{title}</h4> : null}
      {points.length < 2 ? (
        <Empty description="Collecting data points..." image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ margin: '20px 0' }} />
      ) : (
        <div className="ml-pod-metrics-chart">
          <EChart option={option} height={height} ariaLabel={title || seriesNames.join(', ')} />
        </div>
      )}
    </section>
  )
}
