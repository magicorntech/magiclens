import { useMemo } from 'react'
import { typography } from '../../../design-system/tokens'
import { useThemeTokens } from '../../../stores/useAppPalette'
import type { ThemeTokens } from '../../../theme/presets'

/**
 * Chart colors and option fragments, from the theme on screen. Series take
 * `series[i]` in fixed order (validated per theme with the dataviz palette check);
 * status meanings use `status`, never a series slot.
 */
export interface ChartTheme {
  series: readonly string[]
  status: { success: string; warning: string; danger: string; info: string; neutral: string }
  /** Ordered finding severity: danger → warning, then neutral for low. */
  severity: { critical: string; high: string; medium: string; low: string }
  text: string
  textMuted: string
  grid: string
  axis: string
  surface: string
  tooltipBg: string
  tooltipFg: string
  fontSans: string
  fontMono: string
}

export function chartThemeFromTokens(t: ThemeTokens): ChartTheme {
  return {
    series: t.chart.series,
    status: {
      success: t.semantic.success.solid,
      warning: t.semantic.warning.solid,
      danger: t.semantic.danger.solid,
      info: t.semantic.info.solid,
      neutral: t.semantic.neutral.solid
    },
    severity: {
      critical: t.semantic.danger.solid,
      high: mixHex(t.semantic.danger.solid, t.semantic.warning.solid, 0.5),
      medium: t.semantic.warning.solid,
      low: t.semantic.neutral.solid
    },
    text: t.text.primary,
    textMuted: t.text.muted,
    grid: t.chart.grid,
    axis: t.chart.axis,
    surface: t.surface.surface,
    tooltipBg: t.chart.tooltipBg,
    tooltipFg: t.chart.tooltipFg,
    fontSans: typography.fontSans,
    fontMono: typography.fontMono
  }
}

export function useChartTheme(): ChartTheme {
  const tokens = useThemeTokens()
  return useMemo(() => chartThemeFromTokens(tokens), [tokens])
}

/** Recessive axis: muted labels, no axis line or ticks; the grid carries the scale. */
export function valueAxis(theme: ChartTheme) {
  return {
    type: 'value' as const,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: theme.textMuted, fontSize: 10, fontFamily: theme.fontSans },
    splitLine: { lineStyle: { color: theme.grid, width: 1 } }
  }
}

export function categoryAxis(theme: ChartTheme) {
  return {
    type: 'category' as const,
    axisLine: { show: true, lineStyle: { color: theme.grid } },
    axisTick: { show: false },
    axisLabel: { color: theme.textMuted, fontSize: 10, fontFamily: theme.fontSans },
    splitLine: { show: false }
  }
}

export function timeAxis(theme: ChartTheme) {
  return {
    type: 'time' as const,
    axisLine: { show: true, lineStyle: { color: theme.grid } },
    axisTick: { show: false },
    axisLabel: { color: theme.textMuted, fontSize: 10, fontFamily: theme.fontSans, hideOverlap: true },
    splitLine: { show: false }
  }
}

/** Tooltip box in the theme's inverted ink; content is plain HTML built by the caller. */
export function tooltipBase(theme: ChartTheme) {
  return {
    backgroundColor: theme.tooltipBg,
    borderWidth: 0,
    padding: [6, 9] as [number, number],
    textStyle: { color: theme.tooltipFg, fontSize: 11, fontFamily: theme.fontSans },
    extraCssText: 'border-radius: 4px; box-shadow: 0 4px 16px rgba(0,0,0,.18);',
    confine: true,
    transitionDuration: 0
  }
}

export function legendBase(theme: ChartTheme) {
  return {
    top: 0,
    left: 0,
    icon: 'roundRect',
    itemWidth: 10,
    itemHeight: 3,
    itemGap: 14,
    textStyle: { color: theme.textMuted, fontSize: 11, fontFamily: theme.fontSans }
  }
}

/** One tooltip row: colored mark for identity, text in tooltip ink. */
export function tooltipRow(color: string, label: string, value: string): string {
  return (
    `<div style="display:flex;align-items:center;gap:6px;line-height:18px">` +
    `<span style="width:8px;height:3px;border-radius:2px;background:${color};flex-shrink:0"></span>` +
    `<span style="flex:1;opacity:.8">${escapeHtml(label)}</span>` +
    `<b style="font-variant-numeric:tabular-nums;margin-left:12px">${escapeHtml(value)}</b></div>`
  )
}

export function tooltipTitle(text: string): string {
  return `<div style="font-weight:600;margin-bottom:3px">${escapeHtml(text)}</div>`
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

/** Blend two #rrggbb colors; t = 0 gives a, 1 gives b. */
export function mixHex(a: string, b: string, t: number): string {
  const parse = (hex: string): number[] => {
    const h = hex.replace('#', '')
    return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16))
  }
  const [ca, cb] = [parse(a), parse(b)]
  return `#${ca.map((v, i) => Math.round(v + (cb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}
