/**
 * Custom themes. The user's four picks (accent, background, panel, sidebar) are raw colors and are
 * painted exactly as picked. Everything drawn ON them (text, borders, hover and selection tints,
 * the text on the accent fill, the accent used as an indicator) is derived here so it stays
 * readable. When a pick itself causes an accessibility problem, `analyzeCustomPalette` explains it
 * and `improveCustomPalette` proposes adjusted picks, which the editor shows in a preview and
 * saves only when the user applies them. Nothing is replaced silently.
 */
import type { CustomThemeColors } from './colorUtils'
import { contrastRatio, mixHex, normalizeHex } from './colorUtils'
import type { ThemeTokens } from './presets'
import { ensureContrast } from './semanticTokens'

const WHITE = '#ffffff'

function relLum(hex: string): number {
  return (contrastRatio(hex, '#000000') - 1) / 20
}

function isLightColor(hex: string): boolean {
  return contrastRatio(hex, '#000000') > contrastRatio(hex, WHITE)
}

/** Best ink for text on `fill`: the theme's own text/inverse colors, then pure white/black. */
function inkOn(fill: string, candidates: string[]): string {
  return candidates.reduce((best, c) => (contrastRatio(c, fill) > contrastRatio(best, fill) ? c : best))
}

/** Lighten (dark grounds) or darken until `color` stands `min`:1 from `other`. */
function separate(color: string, other: string, min: number): string {
  if (contrastRatio(color, other) >= min) return color
  const a = relLum(color)
  const b = relLum(other)
  // Equal colors: move away from the extreme they are near (white page next to white panel → darker).
  const towards = a > b ? WHITE : a < b ? '#000000' : isLightColor(color) ? '#000000' : WHITE
  for (let t = 0.02; t <= 1.001; t += 0.02) {
    const out = mixHex(color, towards, t)
    if (contrastRatio(out, other) >= min) return out
  }
  return towards
}

/** Panels must stand this far from the page to read as a separate band. */
export const MIN_PANEL_SEPARATION = 1.12

export function resolveCustomTokens(base: ThemeTokens, raw: CustomThemeColors, isDark: boolean): ThemeTokens {
  const accent = normalizeHex(raw.accent)
  const background = normalizeHex(raw.background)
  const surface = normalizeHex(raw.surface)
  const sidebar = normalizeHex(raw.sidebar)
  const grounds = [background, surface]
  // Text follows the panel: the family's text where it reads, else the readable step towards it.
  const lightPanel = isLightColor(surface)
  const ink = lightPanel ? (isDark ? base.text.inverse : base.text.primary) : isDark ? base.text.primary : base.text.inverse
  const primaryText = grounds.reduce((c, g) => ensureContrast(c, g, 7, !lightPanel), ink)
  const secondary = grounds.reduce((c, g) => ensureContrast(c, g, 4.5, !lightPanel), mixHex(primaryText, surface, 0.25))
  const hover = mixHex(surface, primaryText, lightPanel ? 0.035 : 0.05)
  const selected = mixHex(surface, ensureContrast(accent, surface, 3, !lightPanel), lightPanel ? 0.12 : 0.22)
  const mutedGrounds = [background, surface, hover, selected]
  const muted = mutedGrounds.reduce((c, g) => ensureContrast(c, g, 4.5, !lightPanel), mixHex(primaryText, surface, 0.42))
  // Sidebar text: inverted automatically on a sidebar of the opposite lightness (e.g. a dark
  // sidebar in a light theme); the sidebar color itself is kept.
  const sideLight = isLightColor(sidebar)
  const sideInk = ensureContrast(sideLight ? '#111418' : '#f2f4f7', sidebar, 7, !sideLight)
  const shift = (hex: string, t: number): string => mixHex(hex, isLightColor(hex) ? '#000000' : WHITE, t)
  const onPrimary = inkOn(accent, [base.brand.onPrimary, base.text.primary, base.text.inverse, WHITE, '#000000'])
  return {
    ...base,
    name: 'Custom',
    description: 'Your own palette.',
    brand: {
      ...base.brand,
      primary: accent,
      primaryHover: shift(accent, 0.12),
      primaryActive: shift(accent, 0.22),
      onPrimary,
      accent,
      focus: ensureContrast(accent, surface, 3, !lightPanel)
    },
    surface: {
      ...base.surface,
      background,
      backgroundSecondary: mixHex(background, surface, 0.5),
      header: background,
      sidebar,
      surface,
      surfaceElevated: lightPanel ? surface : mixHex(surface, primaryText, 0.06),
      surfaceHover: hover,
      surfaceActive: mixHex(surface, primaryText, lightPanel ? 0.07 : 0.09),
      surfaceSelected: selected
    },
    text: {
      primary: primaryText,
      secondary,
      muted,
      disabled: mixHex(primaryText, surface, 0.6),
      inverse: lightPanel ? WHITE : '#0b0d10'
    },
    sidebarText: {
      primary: sideInk,
      secondary: ensureContrast(mixHex(sideInk, sidebar, 0.25), sidebar, 4.5, !sideLight),
      muted: ensureContrast(mixHex(sideInk, sidebar, 0.4), sidebar, 4.5, !sideLight)
    },
    border: {
      default: mixHex(surface, primaryText, lightPanel ? 0.13 : 0.16),
      subtle: mixHex(surface, primaryText, lightPanel ? 0.07 : 0.09),
      strong: ensureContrast(mixHex(surface, primaryText, 0.4), surface, 3, !lightPanel),
      focus: ensureContrast(accent, surface, 3, !lightPanel)
    },
    interactive: {
      ...base.interactive,
      selected,
      focusRing: ensureContrast(accent, surface, 3, !lightPanel),
      disabled: mixHex(background, surface, 0.5)
    },
    chart: { ...base.chart, grid: mixHex(surface, primaryText, 0.09), axis: muted, tooltipBg: primaryText, tooltipFg: surface }
  }
}

export type CustomIssueId = 'accentVisibility' | 'accentText' | 'panelSeparation' | 'sidebarInverted' | 'familyMismatch'

export interface CustomPaletteIssue {
  id: CustomIssueId
  /** 'fixable' issues are changed by improveCustomPalette; 'info' ones are handled by derived colors. */
  severity: 'fixable' | 'info'
  ratio: number
  min: number
}

/** What is wrong with a custom palette, with the measured contrast for each finding. */
export function analyzeCustomPalette(raw: CustomThemeColors, isDark: boolean): CustomPaletteIssue[] {
  const accent = normalizeHex(raw.accent)
  const background = normalizeHex(raw.background)
  const surface = normalizeHex(raw.surface)
  const sidebar = normalizeHex(raw.sidebar)
  const issues: CustomPaletteIssue[] = []
  const accentOnPanel = contrastRatio(accent, surface)
  if (accentOnPanel < 3) issues.push({ id: 'accentVisibility', severity: 'fixable', ratio: accentOnPanel, min: 3 })
  const bestInk = Math.max(contrastRatio(accent, WHITE), contrastRatio(accent, '#000000'))
  if (bestInk < 4.5) issues.push({ id: 'accentText', severity: 'fixable', ratio: bestInk, min: 4.5 })
  const separation = contrastRatio(surface, background)
  if (separation < MIN_PANEL_SEPARATION) {
    issues.push({ id: 'panelSeparation', severity: 'fixable', ratio: separation, min: MIN_PANEL_SEPARATION })
  }
  if (isLightColor(sidebar) !== isLightColor(surface)) {
    issues.push({ id: 'sidebarInverted', severity: 'info', ratio: contrastRatio(sidebar, surface), min: 0 })
  }
  if (isLightColor(surface) === isDark) {
    issues.push({ id: 'familyMismatch', severity: 'info', ratio: 0, min: 0 })
  }
  return issues
}

/**
 * Smallest change to the picks that clears every fixable issue: the accent steps until it shows
 * on panels (and carries readable text), the panel steps away from the page. Returned as a
 * proposal; the caller decides whether to save it.
 */
export function improveCustomPalette(raw: CustomThemeColors, isDark: boolean): CustomThemeColors {
  const background = normalizeHex(raw.background)
  let surface = normalizeHex(raw.surface)
  if (contrastRatio(surface, background) < MIN_PANEL_SEPARATION) {
    // Dark themes lift the panel; light themes keep panels light and darken the page instead.
    if (isDark || !isLightColor(surface)) surface = separate(surface, background, MIN_PANEL_SEPARATION)
  }
  const page = isDark || !isLightColor(surface) ? background : separate(background, surface, MIN_PANEL_SEPARATION)
  const lightPanel = isLightColor(surface)
  let accent = ensureContrast(normalizeHex(raw.accent), surface, 3, !lightPanel)
  // A mid-tone accent can show on the panel yet carry no readable text: step it further.
  for (let i = 0; i < 20 && Math.max(contrastRatio(accent, WHITE), contrastRatio(accent, '#000000')) < 4.5; i++) {
    accent = mixHex(accent, lightPanel ? '#000000' : WHITE, 0.06)
  }
  return { accent, background: page, surface, sidebar: normalizeHex(raw.sidebar) }
}
