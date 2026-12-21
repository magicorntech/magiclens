import { describe, expect, it } from 'vitest'
import {
  DARK_PRESET_IDS,
  LIGHT_PRESET_IDS,
  THEME_PRESETS,
  migrateLegacyScheme,
  normalizeThemeScheme,
  resolveThemeTokens,
  tokensToAppPalette
} from './presets'
import { contrastRatio } from './colorUtils'

describe('theme presets', () => {
  it('files every preset in a group of its own family, with the same keys', () => {
    expect(LIGHT_PRESET_IDS.every((id) => THEME_PRESETS[id].family === 'light')).toBe(true)
    expect(DARK_PRESET_IDS.every((id) => THEME_PRESETS[id].family === 'dark')).toBe(true)
    expect(new Set([...LIGHT_PRESET_IDS, ...DARK_PRESET_IDS]).size).toBe(LIGHT_PRESET_IDS.length + DARK_PRESET_IDS.length)
    expect(Object.keys(THEME_PRESETS).sort()).toEqual([...LIGHT_PRESET_IDS, ...DARK_PRESET_IDS].sort())
    const shape = (o: object): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? shape(v).map((s) => `${k}.${s}`) : [k]))
    const reference = shape(THEME_PRESETS.cloud).sort()
    for (const preset of Object.values(THEME_PRESETS)) expect(shape(preset).sort()).toEqual(reference)
  })

  it('keeps a preset only in its own family slot', () => {
    expect(normalizeThemeScheme('ocean', 'dark')).toBe('ocean')
    expect(normalizeThemeScheme('ocean', 'light')).toBe('cloud')
    expect(normalizeThemeScheme('lavender', 'dark')).toBe('midnight')
    expect(normalizeThemeScheme('custom', 'light')).toBe('custom')
    expect(normalizeThemeScheme(undefined, 'dark')).toBe('midnight')
  })

  it('maps the pre-v0.1.37 color schemes per family', () => {
    expect(migrateLegacyScheme('white', 'light')).toBe('cloud')
    expect(migrateLegacyScheme('black', 'dark')).toBe('graphite')
    expect(migrateLegacyScheme('slate', 'light')).toBe('slate')
    expect(migrateLegacyScheme('slate', 'dark')).toBe('graphite')
    expect(migrateLegacyScheme('ocean', 'dark')).toBe('midnight')
    expect(migrateLegacyScheme('lagoon', 'dark')).toBe('ocean')
    expect(migrateLegacyScheme('violet', 'light')).toBe('lavender')
    expect(migrateLegacyScheme('rose', 'light')).toBe('cloud')
    expect(migrateLegacyScheme('custom', 'dark')).toBe('custom')
    expect(migrateLegacyScheme(undefined, 'light')).toBe('cloud')
  })

  it('keeps a custom palette exactly as picked and leaves status and charts to the family', () => {
    const custom = { accent: '#ff00aa', background: '#101010', surface: '#181818', sidebar: '#141414' }
    const t = resolveThemeTokens('custom', true, custom)
    const base = THEME_PRESETS.midnight
    expect(t.brand.primary).toBe('#ff00aa')
    expect(t.surface.background).toBe('#101010')
    expect(t.surface.surface).toBe('#181818')
    expect(t.surface.sidebar).toBe('#141414')
    expect(t.semantic).toEqual(base.semantic)
    expect(t.chart.series).toEqual(base.chart.series)
  })

  it('never rewrites a hard custom palette; it derives readable colors on top of it instead', () => {
    // The palette that used to be silently repainted (#838383 accent, #151517 panel).
    const raw = { accent: '#000000', background: '#020204', surface: '#060608', sidebar: '#000000' }
    const t = resolveThemeTokens('custom', true, raw)
    expect(t.brand.primary).toBe('#000000')
    expect(t.surface.surface).toBe('#060608')
    expect(t.surface.background).toBe('#020204')
    expect(t.surface.sidebar).toBe('#000000')
    // Derived tokens stay usable.
    expect(contrastRatio(t.brand.focus, t.surface.surface)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(t.brand.onPrimary, t.brand.primary)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(t.text.primary, t.surface.surface)).toBeGreaterThanOrEqual(7)
    expect(contrastRatio(t.text.muted, t.surface.surfaceSelected)).toBeGreaterThanOrEqual(4.5)
    expect(t.border.default).not.toBe(THEME_PRESETS.midnight.border.default)

    const light = resolveThemeTokens('custom', false, {
      accent: '#ffffff',
      background: '#ffffff',
      surface: '#ffffff',
      sidebar: '#000000'
    })
    expect(light.surface.sidebar).toBe('#000000')
    expect(contrastRatio(light.sidebarText!.primary, light.surface.sidebar)).toBeGreaterThanOrEqual(7)
    expect(contrastRatio(light.brand.focus, light.surface.surface)).toBeGreaterThanOrEqual(3)
  })

  it('keeps terminals dark in light themes', () => {
    const p = tokensToAppPalette(THEME_PRESETS.cloud)
    expect(p.terminalBg).toBe(THEME_PRESETS.midnight.surface.background)
    expect(p.bgLayout).toBe(THEME_PRESETS.cloud.surface.background)
  })
})
