/**
 * Semantic token layer: the one place that turns raw preset colors (themePresets.json, or a
 * custom palette resolved in presets.ts) into the component-level tokens the UI paints with.
 *
 *   raw preset ─► deriveSemanticTokens() ─► semanticCssVars() ─► --ml-* custom properties
 *                                       ├─► buildAntdTheme()   (antd tokens)
 *                                       └─► ThemePreview       (gallery mini dashboards)
 *
 * Surface hierarchy. Dark themes get lighter as they rise. In light themes the page is the
 * darkest band and panels are the lightest:
 *   L0 background         app frame, title/tab strip
 *   L1 sidebar            navigation docks
 *   L2 background-subtle  table header band
 *   L3 panel              main content, cards, table rows
 *   L4 panel-hover / panel-selected   nested and selected items
 *   L5 panel-raised       dropdowns, popovers, dialogs (plus a hairline ring and a soft shadow)
 *
 * Components never compute colors themselves: they read these tokens.
 */
import type { SemanticTone, ThemeTokens } from './presets'
import { contrastRatio, mixHex } from './colorUtils'

export type StatusToneId = 'success' | 'pending' | 'warning' | 'danger' | 'info' | 'neutral'

export interface StatusTokens {
  solid: string
  solidHover: string
  background: string
  foreground: string
  border: string
}

export interface SemanticTokens {
  isDark: boolean
  surfaces: {
    background: string
    backgroundSubtle: string
    backgroundMuted: string
    sidebar: string
    sidebarHover: string
    sidebarActive: string
    panel: string
    panelRaised: string
    panelHover: string
    panelSelected: string
    overlay: string
  }
  typography: {
    primary: string
    secondary: string
    muted: string
    disabled: string
    inverse: string
    link: string
  }
  borders: { subtle: string; default: string; strong: string; focus: string }
  accent: {
    base: string
    hover: string
    active: string
    foreground: string
    subtle: string
    muted: string
    /** The accent as an indicator on panels: the accent itself when it reads, else a derived step. */
    indicator: string
    /** Outline for accent-filled buttons: transparent, unless the fill melts into the panel (custom themes). */
    edge: string
  }
  interaction: {
    hoverBackground: string
    selectedBackground: string
    selectedForeground: string
    selectedBorder: string
    focusRing: string
    disabledBackground: string
  }
  table: {
    header: string
    headerForeground: string
    row: string
    rowAlternate: string
    rowHover: string
    rowSelected: string
    divider: string
  }
  tabs: {
    background: string
    foreground: string
    hoverBackground: string
    activeBackground: string
    activeForeground: string
    activeIndicator: string
  }
  status: Record<StatusToneId, StatusTokens>
  elevation: { ring: string; raised: string }
}

/**
 * Steps `color` towards white or black until it reaches `min`:1 on `ground`.
 * Only used for derived tokens; a user's own color is never rewritten with it.
 */
export function ensureContrast(color: string, ground: string, min: number, towardsLight?: boolean): string {
  if (contrastRatio(color, ground) >= min) return color
  const light = towardsLight ?? contrastRatio('#ffffff', ground) > contrastRatio('#000000', ground)
  const target = light ? '#ffffff' : '#000000'
  for (let t = 0.04; t <= 1.001; t += 0.04) {
    const out = mixHex(color, target, t)
    if (contrastRatio(out, ground) >= min) return out
  }
  return target
}

function statusTokens(tone: SemanticTone): StatusTokens {
  return { solid: tone.solid, solidHover: tone.solidHover, background: tone.bg, foreground: tone.fg, border: tone.border }
}

export function deriveSemanticTokens(t: ThemeTokens): SemanticTokens {
  const isDark = t.family === 'dark'
  const s = t.surface
  const accent = t.brand.primary
  // Indicators (active tab bar, focus ring) need 3:1 and links 4.5:1 on the panel, even when a
  // custom accent does not reach that. Buttons still fill with the raw accent the user picked.
  const indicator = ensureContrast(accent, s.surface, 3, isDark)
  const link = ensureContrast(accent, s.surface, 4.5, isDark)
  return {
    isDark,
    surfaces: {
      background: s.background,
      backgroundSubtle: s.backgroundSecondary,
      backgroundMuted: s.sidebar,
      sidebar: s.sidebar,
      sidebarHover: mixHex(s.sidebar, t.text.primary, isDark ? 0.06 : 0.045),
      sidebarActive: s.surfaceSelected,
      panel: s.surface,
      panelRaised: s.surfaceElevated,
      panelHover: s.surfaceHover,
      panelSelected: s.surfaceSelected,
      overlay: s.surfaceOverlay
    },
    typography: {
      primary: t.text.primary,
      secondary: t.text.secondary,
      muted: t.text.muted,
      disabled: t.text.disabled,
      inverse: t.text.inverse,
      link
    },
    borders: { subtle: t.border.subtle, default: t.border.default, strong: t.border.strong, focus: indicator },
    accent: {
      base: accent,
      hover: t.brand.primaryHover,
      active: t.brand.primaryActive,
      foreground: t.brand.onPrimary,
      subtle: s.surfaceSelected,
      muted: mixHex(s.surface, indicator, isDark ? 0.32 : 0.24),
      indicator,
      // The button keeps the picked fill; a 1px derived edge keeps its shape visible.
      edge: contrastRatio(accent, s.surface) < 1.5 ? indicator : 'rgba(0, 0, 0, 0)'
    },
    interaction: {
      hoverBackground: s.surfaceHover,
      selectedBackground: s.surfaceSelected,
      selectedForeground: t.text.primary,
      selectedBorder: mixHex(s.surfaceSelected, indicator, isDark ? 0.45 : 0.35),
      focusRing: indicator,
      disabledBackground: t.interactive.disabled
    },
    table: {
      header: s.backgroundSecondary,
      headerForeground: t.text.secondary,
      row: s.surface,
      rowAlternate: mixHex(s.surface, s.backgroundSecondary, 0.45),
      rowHover: s.surfaceHover,
      rowSelected: s.surfaceSelected,
      divider: t.border.subtle
    },
    tabs: {
      background: s.background,
      foreground: t.text.secondary,
      hoverBackground: mixHex(s.background, t.text.primary, isDark ? 0.06 : 0.05),
      activeBackground: s.surface,
      activeForeground: t.text.primary,
      activeIndicator: indicator
    },
    status: {
      success: statusTokens(t.semantic.success),
      pending: statusTokens(t.semantic.pending),
      warning: statusTokens(t.semantic.warning),
      danger: statusTokens(t.semantic.danger),
      info: statusTokens(t.semantic.info),
      neutral: statusTokens(t.semantic.neutral)
    },
    elevation: {
      ring: `0 0 0 1px ${t.border.default}`,
      raised: isDark
        ? `0 0 0 1px ${t.border.default}, 0 10px 28px rgba(0, 0, 0, 0.45)`
        : `0 0 0 1px ${t.border.default}, 0 8px 24px rgba(15, 23, 42, 0.08)`
    }
  }
}

/** Every semantic token as a CSS custom property. The older --ml-* names are aliased in buildTheme. */
export function semanticCssVars(x: SemanticTokens): Record<string, string> {
  const v: Record<string, string> = {
    // Surfaces
    '--ml-background': x.surfaces.background,
    '--ml-background-subtle': x.surfaces.backgroundSubtle,
    '--ml-background-muted': x.surfaces.backgroundMuted,
    '--ml-sidebar': x.surfaces.sidebar,
    '--ml-sidebar-hover-bg': x.surfaces.sidebarHover,
    '--ml-sidebar-active-bg': x.surfaces.sidebarActive,
    '--ml-panel': x.surfaces.panel,
    '--ml-panel-raised': x.surfaces.panelRaised,
    '--ml-panel-hover': x.surfaces.panelHover,
    '--ml-panel-selected': x.surfaces.panelSelected,
    '--ml-overlay': x.surfaces.overlay,
    // Typography
    '--ml-text-primary': x.typography.primary,
    '--ml-text-secondary': x.typography.secondary,
    '--ml-text-muted': x.typography.muted,
    '--ml-text-disabled': x.typography.disabled,
    '--ml-text-inverse': x.typography.inverse,
    '--ml-text-link': x.typography.link,
    // Borders
    '--ml-border-subtle': x.borders.subtle,
    '--ml-border-default': x.borders.default,
    '--ml-border-strong': x.borders.strong,
    '--ml-border-focus': x.borders.focus,
    // Accent
    '--ml-accent': x.accent.base,
    '--ml-accent-hover': x.accent.hover,
    '--ml-accent-active': x.accent.active,
    '--ml-accent-foreground': x.accent.foreground,
    '--ml-accent-subtle': x.accent.subtle,
    '--ml-accent-muted': x.accent.muted,
    '--ml-accent-indicator': x.accent.indicator,
    '--ml-accent-edge': x.accent.edge,
    // Interaction
    '--ml-hover-bg': x.interaction.hoverBackground,
    '--ml-selected-bg': x.interaction.selectedBackground,
    '--ml-selected-fg': x.interaction.selectedForeground,
    '--ml-selected-border': x.interaction.selectedBorder,
    '--ml-focus-ring': x.interaction.focusRing,
    '--ml-disabled-bg': x.interaction.disabledBackground,
    // Tables
    '--ml-table-header': x.table.header,
    '--ml-table-header-fg': x.table.headerForeground,
    '--ml-table-row': x.table.row,
    '--ml-table-row-alt': x.table.rowAlternate,
    '--ml-table-row-hover': x.table.rowHover,
    '--ml-table-row-selected': x.table.rowSelected,
    '--ml-table-divider': x.table.divider,
    // Tabs
    '--ml-tab-bg': x.tabs.background,
    '--ml-tab-fg': x.tabs.foreground,
    '--ml-tab-hover-bg': x.tabs.hoverBackground,
    '--ml-tab-active-bg': x.tabs.activeBackground,
    '--ml-tab-active-fg': x.tabs.activeForeground,
    '--ml-tab-active-indicator': x.tabs.activeIndicator,
    // Elevation
    '--ml-elevation-ring': x.elevation.ring,
    '--ml-elevation-raised': x.elevation.raised
  }
  for (const [name, tone] of Object.entries(x.status)) {
    // Components read the long form (--ml-status-<tone>-*); the short form follows the spec names.
    v[`--ml-status-${name}-solid`] = tone.solid
    v[`--ml-status-${name}-solid-hover`] = tone.solidHover
    v[`--ml-status-${name}-bg`] = tone.background
    v[`--ml-status-${name}-fg`] = tone.foreground
    v[`--ml-status-${name}-border`] = tone.border
    const short = name === 'danger' ? 'error' : name
    v[`--ml-${short}`] = tone.solid
    v[`--ml-${short}-background`] = tone.background
    v[`--ml-${short}-foreground`] = tone.foreground
  }
  v['--ml-danger'] = x.status.danger.solid
  return v
}
