import { useEffect, useRef } from 'react'
import type { ECElementEvent } from 'echarts/core'
import { echarts, type ChartOption } from './echarts'

interface EChartProps {
  option: ChartOption
  height: number
  /** Read by screen readers; describe what the chart shows, not how it looks. */
  ariaLabel: string
  onClick?: (event: ECElementEvent) => void
  className?: string
}

/**
 * Thin ECharts host: one instance per mount, options replaced on change, resized with
 * its container (rAF-batched so a sidebar drag never re-renders mid-frame).
 */
export function EChart({ option, height, ariaLabel, onClick, className }: EChartProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const clickRef = useRef(onClick)
  clickRef.current = onClick

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const chart = echarts.init(host, undefined, { renderer: 'canvas' })
    chartRef.current = chart
    chart.on('click', (event) => clickRef.current?.(event as ECElementEvent))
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
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    chartRef.current?.setOption(
      { animation: !reduceMotion, animationDuration: 260, animationDurationUpdate: 200, ...option },
      { notMerge: true, lazyUpdate: true }
    )
  }, [option])

  return (
    <div
      ref={hostRef}
      className={className}
      style={{ height, width: '100%', cursor: onClick ? 'pointer' : undefined }}
      role="img"
      aria-label={ariaLabel}
    />
  )
}
