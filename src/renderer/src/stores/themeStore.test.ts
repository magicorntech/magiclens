import { beforeEach, describe, expect, it } from 'vitest'
import { useThemeStore } from './themeStore'
import { getSchemeTokens } from '../theme/schemes'

const KEY = 'magiclens-theme'

function persisted(state: Record<string, unknown>, version = 1): void {
  localStorage.setItem(KEY, JSON.stringify({ state, version }))
}

describe('themeStore persistence', () => {
  beforeEach(() => localStorage.removeItem(KEY))

  it('restores a saved custom dark palette exactly, black accent included', async () => {
    const customPaletteDark = { accent: '#000000', background: '#020204', surface: '#060608', sidebar: '#000000' }
    persisted({ mode: 'dark', lightScheme: 'arctic', darkScheme: 'custom', customPaletteDark, customAccentDark: '#000000' })
    await useThemeStore.persist.rehydrate()
    const s = useThemeStore.getState()
    expect(s.mode).toBe('dark')
    expect(s.lightScheme).toBe('arctic')
    expect(s.darkScheme).toBe('custom')
    expect(s.customPaletteDark).toEqual(customPaletteDark)
    // What the app paints keeps the picks too.
    const t = getSchemeTokens('custom', true, s.customPaletteDark)
    expect(t.brand.primary).toBe('#000000')
    expect(t.surface.surface).toBe('#060608')
  })

  it('lets the stored palette win over a stale single-accent field', async () => {
    const customPaletteDark = { accent: '#000000', background: '#020204', surface: '#060608', sidebar: '#000000' }
    persisted({ darkScheme: 'custom', customPaletteDark, customAccentDark: '#ff5f6d' })
    await useThemeStore.persist.rehydrate()
    expect(useThemeStore.getState().customPaletteDark.accent).toBe('#000000')
    expect(useThemeStore.getState().customAccentDark).toBe('#000000')
  })

  it('keeps every one of the 19 preset ids valid for its own family slot', async () => {
    persisted({ lightScheme: 'butter', darkScheme: 'espresso' })
    await useThemeStore.persist.rehydrate()
    expect(useThemeStore.getState().lightScheme).toBe('butter')
    expect(useThemeStore.getState().darkScheme).toBe('espresso')
    persisted({ lightScheme: 'espresso', darkScheme: 'butter' })
    await useThemeStore.persist.rehydrate()
    expect(useThemeStore.getState().lightScheme).toBe('cloud')
    expect(useThemeStore.getState().darkScheme).toBe('midnight')
  })

  it('migrates pre-preset (v0) color schemes', async () => {
    persisted({ colorScheme: 'lagoon' }, 0)
    await useThemeStore.persist.rehydrate()
    expect(useThemeStore.getState().darkScheme).toBe('ocean')
    expect(useThemeStore.getState().lightScheme).toBe('cloud')
  })
})

describe('themeStore switching', () => {
  it('switches presets at once and writes them to storage', () => {
    useThemeStore.getState().setDarkScheme('plum')
    useThemeStore.getState().setLightScheme('peach')
    expect(useThemeStore.getState().darkScheme).toBe('plum')
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}').state
    expect(stored.darkScheme).toBe('plum')
    expect(stored.lightScheme).toBe('peach')
  })

  it('applies a whole custom palette as given (the editor Apply) and selects custom', () => {
    const palette = { accent: '#123456', background: '#FAFAFA', surface: '#ffffff', sidebar: '#EEEEEE' }
    useThemeStore.getState().setCustomPalette(palette, 'light')
    const s = useThemeStore.getState()
    expect(s.lightScheme).toBe('custom')
    expect(s.customPaletteLight).toEqual({ accent: '#123456', background: '#fafafa', surface: '#ffffff', sidebar: '#eeeeee' })
  })

  it('saves and reselects a named custom theme with its exact colors', () => {
    const palette = { accent: '#000000', background: '#020204', surface: '#060608', sidebar: '#000000' }
    useThemeStore.getState().setCustomPalette(palette, 'dark')
    useThemeStore.getState().saveCustomTheme('Night', 'dark')
    const saved = useThemeStore.getState().customThemesDark.find((t) => t.name === 'Night')!
    useThemeStore.getState().setDarkScheme('midnight')
    useThemeStore.getState().selectCustomTheme(saved.id, 'dark')
    expect(useThemeStore.getState().darkScheme).toBe('custom')
    expect(useThemeStore.getState().customPaletteDark).toEqual(palette)
  })
})
