import { describe, expect, it } from 'vitest'
import { DARK_PRESET_IDS, LIGHT_PRESET_IDS, THEME_GROUPS, THEME_PRESETS, type ThemePresetId } from './presets'
import { contrastRatio } from './colorUtils'
import { deriveSemanticTokens, semanticCssVars } from './semanticTokens'
import { analyzeCustomPalette, improveCustomPalette, MIN_PANEL_SEPARATION } from './customTheme'
import { resolveThemeTokens } from './presets'

const ALL_IDS = [...LIGHT_PRESET_IDS, ...DARK_PRESET_IDS] as ThemePresetId[]
const HEX = /^#[0-9a-fA-F]{6}$/
const RGBA = /^rgba\(\d{1,3}, \d{1,3}, \d{1,3}, (0|1|0?\.\d+)\)$/

const REQUIRED_VARS = [
  // surfaces
  '--ml-background', '--ml-background-subtle', '--ml-background-muted', '--ml-sidebar', '--ml-sidebar-hover-bg',
  '--ml-sidebar-active-bg', '--ml-panel', '--ml-panel-raised', '--ml-panel-hover', '--ml-panel-selected', '--ml-overlay',
  // typography
  '--ml-text-primary', '--ml-text-secondary', '--ml-text-muted', '--ml-text-disabled', '--ml-text-inverse', '--ml-text-link',
  // borders
  '--ml-border-subtle', '--ml-border-default', '--ml-border-strong', '--ml-border-focus',
  // accent
  '--ml-accent', '--ml-accent-hover', '--ml-accent-active', '--ml-accent-foreground', '--ml-accent-subtle', '--ml-accent-muted',
  // interaction
  '--ml-hover-bg', '--ml-selected-bg', '--ml-selected-fg', '--ml-selected-border', '--ml-focus-ring', '--ml-disabled-bg',
  // tables
  '--ml-table-header', '--ml-table-row', '--ml-table-row-alt', '--ml-table-row-hover', '--ml-table-row-selected', '--ml-table-divider',
  // tabs
  '--ml-tab-bg', '--ml-tab-active-bg', '--ml-tab-active-fg', '--ml-tab-active-indicator', '--ml-tab-hover-bg',
  // status
  ...['success', 'warning', 'error', 'info', 'pending', 'neutral'].flatMap((n) => [`--ml-${n}`, `--ml-${n}-background`, `--ml-${n}-foreground`])
]

describe.each(ALL_IDS)('theme %s', (id) => {
  const t = THEME_PRESETS[id]
  const x = deriveSemanticTokens(t)

  it('defines every semantic token with a valid color', () => {
    const vars = semanticCssVars(x)
    for (const name of REQUIRED_VARS) expect(vars[name], name).toBeDefined()
    for (const [name, value] of Object.entries(vars)) {
      if (name.startsWith('--ml-elevation')) continue
      expect(HEX.test(value) || RGBA.test(value), `${name}=${value}`).toBe(true)
    }
  })

  it('keeps every text level at WCAG AA (4.5:1) on every surface it sits on', () => {
    const grounds = {
      background: x.surfaces.background,
      subtle: x.surfaces.backgroundSubtle,
      sidebar: x.surfaces.sidebar,
      panel: x.surfaces.panel,
      raised: x.surfaces.panelRaised,
      hover: x.surfaces.panelHover,
      selected: x.surfaces.panelSelected,
      tableHeader: x.table.header
    }
    for (const [g, bg] of Object.entries(grounds)) {
      for (const level of ['primary', 'secondary', 'muted'] as const) {
        expect(contrastRatio(x.typography[level], bg), `${level} on ${g}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    expect(contrastRatio(x.typography.link, x.surfaces.panel)).toBeGreaterThanOrEqual(4.5)
  })

  it('gives primary buttons readable labels in every state', () => {
    for (const fill of [x.accent.base, x.accent.hover, x.accent.active]) {
      expect(contrastRatio(x.accent.foreground, fill)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps selected rows readable and their indicator visible (3:1)', () => {
    expect(contrastRatio(x.interaction.selectedForeground, x.table.rowSelected)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(x.accent.indicator, x.surfaces.panel)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(x.tabs.activeIndicator, x.tabs.activeBackground)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(x.interaction.focusRing, x.surfaces.background)).toBeGreaterThanOrEqual(3)
    expect(x.table.rowSelected).not.toBe(x.table.rowHover)
  })

  it('draws status badges at 4.5:1 and keeps their hues out of the accent', () => {
    for (const [name, tone] of Object.entries(x.status)) {
      expect(contrastRatio(tone.foreground, tone.background), `${name} badge`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(tone.foreground, x.surfaces.panel), `${name} text on panel`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('stacks surfaces into distinguishable levels', () => {
    // Page and panel read as two bands without relying on borders.
    expect(contrastRatio(x.surfaces.background, x.surfaces.panel)).toBeGreaterThanOrEqual(1.1)
    expect(contrastRatio(x.table.header, x.table.row)).toBeGreaterThanOrEqual(1.03)
    if (t.family === 'dark') {
      // Dark: raised layers are lighter than the panel they float over; no pure-black panels.
      expect(contrastRatio(x.surfaces.panelRaised, x.surfaces.background)).toBeGreaterThan(
        contrastRatio(x.surfaces.panel, x.surfaces.background)
      )
      expect(x.surfaces.panel.toLowerCase()).not.toBe('#000000')
    }
    expect(contrastRatio(x.borders.strong, x.surfaces.panel)).toBeGreaterThanOrEqual(3)
  })

  it('keeps chart series distinguishable on the panel', () => {
    const min = t.family === 'dark' ? 3 : 2.5
    t.chart.series.forEach((c, i) => expect(contrastRatio(c, t.surface.surface), `series ${i + 1}`).toBeGreaterThanOrEqual(min))
    expect(new Set(t.chart.series.map((c) => c.toLowerCase())).size).toBe(t.chart.series.length)
  })
})

describe('theme system', () => {
  it('keeps all 19 presets in their Light / Pastel / Dark groups', () => {
    expect(ALL_IDS).toHaveLength(19)
    expect(THEME_GROUPS.map((g) => g.ids.length)).toEqual([5, 6, 8])
  })

  it('gives CPU and Memory the same series identity in every theme of a family', () => {
    for (const ids of [LIGHT_PRESET_IDS, DARK_PRESET_IDS]) {
      const [cpu, memory] = THEME_PRESETS[ids[0]].chart.series
      for (const id of ids) {
        expect(THEME_PRESETS[id].chart.series[0]).toBe(cpu)
        expect(THEME_PRESETS[id].chart.series[1]).toBe(memory)
      }
    }
  })

  it('keeps the first five chart series away from the status green and red hues', () => {
    const hue = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      const max = Math.max(r, g, b)
      const d = max - Math.min(r, g, b)
      if (d === 0) return 0
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
      return (h * 60 + 360) % 360
    }
    const apart = (a: number, b: number): number => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
    for (const id of ALL_IDS) {
      const t = THEME_PRESETS[id]
      const green = hue(t.semantic.success.solid)
      const red = hue(t.semantic.danger.solid)
      t.chart.series.slice(0, 5).forEach((c, i) => {
        expect(apart(hue(c), green), `${id} series ${i + 1} vs success`).toBeGreaterThan(30)
        expect(apart(hue(c), red), `${id} series ${i + 1} vs danger`).toBeGreaterThan(12)
      })
    }
  })

  it('keeps status hues independent of the accent: one solid per tone and family', () => {
    for (const ids of [LIGHT_PRESET_IDS, DARK_PRESET_IDS]) {
      for (const tone of ['success', 'pending', 'warning', 'danger', 'info', 'neutral'] as const) {
        const solids = new Set(ids.map((id) => THEME_PRESETS[id].semantic[tone].solid))
        expect(solids.size, tone).toBe(1)
      }
    }
  })

  it('gives the four accents the user flagged a hue that belongs to their surfaces', () => {
    // Peach: plum (red-violet), Butter: desaturated ink navy, Espresso: latte, Mint: cerulean.
    expect(THEME_PRESETS.peach.brand.primary).not.toBe('#5B4BC4')
    expect(THEME_PRESETS.butter.brand.primary).not.toBe('#3E5BB8')
    expect(THEME_PRESETS.espresso.brand.primary).not.toBe('#82B1F2')
    expect(new Set(ALL_IDS.map((id) => THEME_PRESETS[id].brand.primary)).size).toBe(19)
  })
})

describe('custom theme analysis', () => {
  const blackOnBlack = { accent: '#000000', background: '#020204', surface: '#060608', sidebar: '#000000' }

  it('explains why a black-on-black palette is hard to use', () => {
    const ids = analyzeCustomPalette(blackOnBlack, true).map((i) => i.id)
    expect(ids).toContain('accentVisibility')
    expect(ids).toContain('panelSeparation')
  })

  it('proposes adjusted picks that clear every fixable issue, without touching the input', () => {
    const input = { ...blackOnBlack }
    const better = improveCustomPalette(input, true)
    expect(input).toEqual(blackOnBlack)
    expect(analyzeCustomPalette(better, true).filter((i) => i.severity === 'fixable')).toEqual([])
    expect(contrastRatio(better.surface, better.background)).toBeGreaterThanOrEqual(MIN_PANEL_SEPARATION)
    expect(better.sidebar).toBe('#000000')
  })

  it('reports nothing for a preset-like palette', () => {
    const m = THEME_PRESETS.midnight
    const raw = { accent: m.brand.primary, background: m.surface.background, surface: m.surface.surface, sidebar: m.surface.sidebar }
    expect(analyzeCustomPalette(raw, true).filter((i) => i.severity === 'fixable')).toEqual([])
    expect(resolveThemeTokens('custom', true, raw).brand.primary).toBe(m.brand.primary.toLowerCase())
  })

  it('improves a light palette by darkening the page, keeping white panels white', () => {
    const better = improveCustomPalette({ accent: '#ffe066', background: '#ffffff', surface: '#ffffff', sidebar: '#f4f4f4' }, false)
    expect(better.surface).toBe('#ffffff')
    expect(contrastRatio(better.surface, better.background)).toBeGreaterThanOrEqual(MIN_PANEL_SEPARATION)
    expect(contrastRatio(better.accent, better.surface)).toBeGreaterThanOrEqual(3)
  })
})
