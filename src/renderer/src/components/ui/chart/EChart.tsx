import { useEffect, useRef } from 'react'
import type { ECElementEvent } from 'echarts/core'
import { echarts, type ChartOption } from './echarts'

interface EChartProps {
  option: ChartOption
  /**
   * Plot height in px, or `'fill'` to cover a positioned parent that sets its own height. Fill
   * keeps the canvas out of the layout, so a chart can grow with its card without the canvas
   * holding the card open afterwards.
   */
  height: number | 'fill'
  /** Read by screen readers; describe what the chart shows, not how it looks. */
  ariaLabel: string
  onClick?: (event: ECElementEvent) => void
  className?: string
  /** Charts that share a group move their crosshair and tooltip together. */
  group?: string
  /** Series to emphasize while the rest dim; null clears it. Leave undefined to not manage it. */
  highlightSeriesId?: string | null
  /** The series under the pointer, or null once it leaves. */
  onHoverSeries?: (seriesId: string | null) => void
}

/**
 * Thin ECharts host: one instance per mount, options replaced on change, resized with
 * its container (rAF-batched so a sidebar drag never re-renders mid-frame).
 *
 * The canvas has no keyboard path of its own: a chart whose marks open something must offer the
 * same targets as real controls beside it (a legend of buttons, a table).
 */
export function EChart({
  option,
  height,
  ariaLabel,
  onClick,
  className,
  group,
  highlightSeriesId,
  onHoverSeries
}: EChartProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const clickRef = useRef(onClick)
  clickRef.current = onClick
  const hoverRef = useRef(onHoverSeries)
  hoverRef.current = onHoverSeries

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const chart = echarts.init(host, undefined, { renderer: 'canvas' })
    chartRef.current = chart
    chart.on('click', (event) => clickRef.current?.(event as ECElementEvent))
    chart.on('mouseover', (event) => {
      const e = event as ECElementEvent
      if (e.componentType === 'series' && e.seriesId != null) hoverRef.current?.(String(e.seriesId))
    })
    chart.on('mouseout', () => hoverRef.current?.(null))
    chart.on('globalout', () => hoverRef.current?.(null))
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => chart.resize())
    })
    observer.observe(host)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !group) return
    chart.group = group
    echarts.connect(group)
    return () => {
      // The instance may already be disposed by the mount effect's cleanup.
      if (!chart.isDisposed()) chart.group = ''
    }
  }, [group])

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    chartRef.current?.setOption(
      { animation: !reduceMotion, animationDuration: 260, animationDurationUpdate: 200, ...option },
      { notMerge: true, lazyUpdate: true }
    )
  }, [option])

  const highlightedRef = useRef<string | null>(null)
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || highlightSeriesId === undefined || highlightedRef.current === highlightSeriesId) return
    highlightedRef.current = highlightSeriesId
    // `escapeConnect`: every chart of a group gets the same prop, so nothing needs forwarding.
    chart.dispatchAction({ type: 'downplay', escapeConnect: true })
    if (highlightSeriesId !== null) chart.dispatchAction({ type: 'highlight', seriesId: highlightSeriesId, escapeConnect: true })
  }, [highlightSeriesId])

  return (
    <div
      ref={hostRef}
      className={className}
      style={
        height === 'fill'
          ? { position: 'absolute', inset: 0, cursor: onClick ? 'pointer' : undefined }
          : { height, width: '100%', cursor: onClick ? 'pointer' : undefined }
      }
      role="img"
      aria-label={ariaLabel}
    />
  )
}
