/**
 * The MagicLens theme presets, in three groups (THEME_GROUPS): light, pastel (both used in
 * Light mode) and dark.
 * Values live in themePresets.json, which the brand skill's contrast check also reads.
 * Everything that paints the UI (antd tokens, --ml-* variables, terminals, charts) resolves
 * through `resolveThemeTokens`, so a preset change reaches every page at once.
 */
import presetsJson from './themePresets.json'
import { darken, lighten, mixHex, type CustomThemeColors } from './colorUtils'
import type { AppPalette } from './palette'

export type ThemeFamily = 'light' | 'dark'
export type ThemePresetId =
  | 'cloud'
  | 'slate'
  | 'lavender'
  | 'dune'
  | 'arctic'
  | 'contrast'
  | 'peach'
  | 'mint'
  | 'sky'
  | 'rose'
  | 'butter'
  | 'midnight'
  | 'graphite'
  | 'ocean'
  | 'onyx'
  | 'forest'
  | 'plum'
  | 'espresso'
  | 'dusk'
/** What the store keeps per family: a preset, or the user's own custom palette. */
export type ThemeSchemeId = ThemePresetId | 'custom'

export interface SemanticTone {
  fg: string
  bg: string
  border: string
  solid: string
  solidHover: string
}

export interface ThemeTokens {
  name: string
  family: ThemeFamily
  description: string
  brand: {
    primary: string
    primaryHover: string
    primaryActive: string
    onPrimary: string
    secondary: string
    accent: string
    focus: string
  }
  surface: {
    background: string
    backgroundSecondary: string
    sidebar: string
    header: string
    surface: string
    surfaceHover: string
    surfaceActive: string
    surfaceElevated: string
    surfaceOverlay: string
    surfaceSelected: string
  }
  text: { primary: string; secondary: string; muted: string; disabled: string; inverse: string }
  border: { default: string; subtle: string; strong: string; focus: string }
  interactive: { hover: string; active: string; selected: string; focusRing: string; disabled: string }
  semantic: Record<'success' | 'warning' | 'danger' | 'info' | 'neutral', SemanticTone>
  chart: { series: string[]; grid: string; axis: string; tooltipBg: string; tooltipFg: string }
}

export const THEME_PRESETS = presetsJson.themes as Record<ThemePresetId, ThemeTokens>

export type ThemeGroupId = 'light' | 'pastel' | 'dark'

/** Gallery sections, in display order. Pastels are light themes: they fill the Light-mode slot. */
export const THEME_GROUPS: { id: ThemeGroupId; family: ThemeFamily; ids: ThemePresetId[] }[] = [
  { id: 'light', family: 'light', ids: ['cloud', 'slate', 'arctic', 'contrast', 'dune'] },
  { id: 'pastel', family: 'light', ids: ['lavender', 'peach', 'mint', 'sky', 'rose', 'butter'] },
  { id: 'dark', family: 'dark', ids: ['midnight', 'graphite', 'onyx', 'forest', 'ocean', 'dusk', 'plum', 'espresso'] }
]

export const LIGHT_PRESET_IDS: ThemePresetId[] = THEME_GROUPS.filter((g) => g.family === 'light').flatMap((g) => g.ids)
export const DARK_PRESET_IDS: ThemePresetId[] = THEME_GROUPS.filter((g) => g.family === 'dark').flatMap((g) => g.ids)
export const DEFAULT_PRESET: Record<ThemeFamily, ThemePresetId> = { light: 'cloud', dark: 'midnight' }

export function isThemePresetId(value: unknown): value is ThemePresetId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(THEME_PRESETS, value)
}

/** Keeps a stored scheme only if it is valid for that family (no dark preset in the light slot). */
export function normalizeThemeScheme(value: unknown, family: ThemeFamily): ThemeSchemeId {
  if (value === 'custom') return 'custom'
  if (isThemePresetId(value) && THEME_PRESETS[value].family === family) return value
  return DEFAULT_PRESET[family]
}

/**
 * The 22 color schemes before v0.1.37, mapped to the closest preset per family.
 * `slate` and `ocean` were scheme ids too, so this must only run on pre-preset state.
 */
const LEGACY_SCHEME_MAP: Record<string, Record<ThemeFamily, ThemePresetId>> = {
  white: { light: 'cloud', dark: 'graphite' },
  black: { light: 'cloud', dark: 'graphite' },
  ember: { light: 'cloud', dark: 'graphite' },
  slate: { light: 'slate', dark: 'graphite' },
  nightcape: { light: 'slate', dark: 'graphite' },
  lagoon: { light: 'cloud', dark: 'ocean' },
  violet: { light: 'lavender', dark: 'midnight' },
  orchid: { light: 'lavender', dark: 'midnight' },
  nebula: { light: 'lavender', dark: 'midnight' },
  moonprism: { light: 'lavender', dark: 'midnight' },
  shadowflame: { light: 'lavender', dark: 'midnight' }
}

export function migrateLegacyScheme(value: unknown, family: ThemeFamily): ThemeSchemeId {
  if (value === 'custom') return 'custom'
  if (typeof value !== 'string') return DEFAULT_PRESET[family]
  return LEGACY_SCHEME_MAP[value]?.[family] ?? DEFAULT_PRESET[family]
}

/**
 * Full token set for what the user picked. A custom palette replaces the accent and the three
 * surfaces on top of the family's default preset; text, borders, status and chart colors stay
 * the preset's measured values, so status still reads the same.
 */
export function resolveThemeTokens(
  scheme: ThemeSchemeId,
  isDark: boolean,
  custom?: CustomThemeColors
): ThemeTokens {
  const family: ThemeFamily = isDark ? 'dark' : 'light'
  if (scheme !== 'custom' || !custom) {
    return THEME_PRESETS[normalizeThemeScheme(scheme === 'custom' ? null : scheme, family) as ThemePresetId]
  }
  const base = THEME_PRESETS[DEFAULT_PRESET[family]]
  const accent = custom.accent
  const shift = isDark ? lighten : darken
  return {
    ...base,
    name: 'Custom',
    brand: {
      ...base.brand,
      primary: accent,
      primaryHover: shift(accent, 0.12),
      primaryActive: shift(accent, 0.22),
      accent,
      focus: accent
    },
    surface: {
      ...base.surface,
      background: custom.background,
      backgroundSecondary: mixHex(custom.background, custom.surface, 0.5),
      header: custom.background,
      sidebar: custom.sidebar,
      surface: custom.surface,
      surfaceElevated: isDark ? lighten(custom.surface, 0.04) : custom.surface,
      surfaceHover: mixHex(custom.surface, base.text.primary, isDark ? 0.05 : 0.03),
      surfaceActive: mixHex(custom.surface, base.text.primary, isDark ? 0.09 : 0.07),
      surfaceSelected: mixHex(custom.surface, accent, isDark ? 0.2 : 0.1)
    },
    border: { ...base.border, focus: accent },
    interactive: { ...base.interactive, selected: mixHex(custom.surface, accent, isDark ? 0.2 : 0.1), focusRing: accent }
  }
}

/** Legacy palette shape still read by terminals and older components. */
export function tokensToAppPalette(t: ThemeTokens): AppPalette {
  const isDark = t.family === 'dark'
  const terminal = isDark ? t : THEME_PRESETS.midnight
  return {
    primary: t.brand.primary,
    primaryHover: t.brand.primaryHover,
    info: t.semantic.info.solid,
    success: t.semantic.success.solid,
    warning: t.semantic.warning.solid,
    error: t.semantic.danger.solid,
    bgLayout: t.surface.background,
    bgContainer: t.surface.surface,
    bgElevated: t.surface.surfaceElevated,
    bgSpotlight: isDark ? t.surface.surfaceElevated : t.surface.backgroundSecondary,
    border: t.border.default,
    borderSecondary: t.border.subtle,
    text: t.text.primary,
    textSecondary: t.text.secondary,
    textTertiary: t.text.muted,
    sidebarBg: t.surface.sidebar,
    sidebarText: t.text.primary,
    sidebarMuted: t.text.secondary,
    sidebarSubtle: t.text.muted,
    sidebarDivider: t.border.subtle,
    sidebarHover: t.interactive.hover,
    sidebarActive: t.interactive.active,
    sidebarControlBg: t.surface.surface,
    sidebarControlBorder: t.border.default,
    resourceSiderBg: t.surface.sidebar,
    panelBg: t.surface.surface,
    terminalBg: terminal.surface.background,
    terminalFg: terminal.text.primary,
    terminalMuted: terminal.text.muted,
    shadow: 'none',
    selectionBg: t.interactive.selected
  }
}
