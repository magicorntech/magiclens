// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '../../i18n'
import { useThemeStore } from '../../stores/themeStore'
import { THEME_PRESETS, type ThemePresetId } from '../../theme/presets'
import { AppearanceSettings, presetHintKey } from './AppearanceSettings'

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
}

if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false
  })) as typeof window.matchMedia
}

function show(theme: { mode: 'light' | 'dark' | 'system'; lightScheme?: ThemePresetId; darkScheme?: ThemePresetId }): void {
  useThemeStore.setState({ lightScheme: 'cloud', darkScheme: 'midnight', ...theme })
  render(<AppearanceSettings />)
}

const pressed = (name: string): string | null => screen.getByRole('button', { name }).getAttribute('aria-pressed')

describe('Appearance settings', () => {
  beforeEach(() => {
    void i18n.changeLanguage('en')
  })

  afterEach(cleanup)

  it('marks the mode in use and switches it', () => {
    show({ mode: 'light' })
    expect(pressed('Light')).toBe('true')
    expect(pressed('System')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }))
    expect(useThemeStore.getState().mode).toBe('dark')
    expect(pressed('Dark')).toBe('true')
  })

  it('names the theme each mode uses and marks its swatch', () => {
    show({ mode: 'system', lightScheme: 'slate', darkScheme: 'ocean' })
    expect(screen.getByText(THEME_PRESETS.slate.name)).toBeTruthy()
    expect(screen.getByText(THEME_PRESETS.ocean.name)).toBeTruthy()
    expect(pressed(THEME_PRESETS.slate.name)).toBe('true')
    expect(pressed(THEME_PRESETS.ocean.name)).toBe('true')
    expect(pressed(THEME_PRESETS.cloud.name)).toBe('false')
  })

  it('has a swatch for every preset', () => {
    show({ mode: 'system' })
    for (const preset of Object.values(THEME_PRESETS)) {
      expect(screen.getByRole('button', { name: preset.name })).toBeTruthy()
    }
  })

  it('follows a pick into its mode when the app is pinned to the other one', () => {
    show({ mode: 'light' })
    fireEvent.click(screen.getByRole('button', { name: THEME_PRESETS.ocean.name }))
    expect(useThemeStore.getState().darkScheme).toBe('ocean')
    expect(useThemeStore.getState().mode).toBe('dark')
  })

  it('leaves System alone when a theme is picked', () => {
    show({ mode: 'system' })
    fireEvent.click(screen.getByRole('button', { name: THEME_PRESETS.mint.name }))
    expect(useThemeStore.getState().lightScheme).toBe('mint')
    expect(useThemeStore.getState().mode).toBe('system')
  })

  it('resets both themes, and has nothing to reset at the defaults', () => {
    show({ mode: 'system', lightScheme: 'slate', darkScheme: 'ocean' })
    const reset = screen.getByRole('button', { name: /Reset to Cloud \/ Midnight/ }) as HTMLButtonElement
    expect(reset.disabled).toBe(false)
    fireEvent.click(reset)
    expect(useThemeStore.getState().lightScheme).toBe('cloud')
    expect(useThemeStore.getState().darkScheme).toBe('midnight')
    expect((screen.getByRole('button', { name: /Reset to Cloud \/ Midnight/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('has a description for every preset in each locale', () => {
    for (const locale of ['en', 'tr', 'de', 'fr', 'ja', 'ko', 'zh']) {
      const t = i18n.getFixedT(locale)
      for (const id of Object.keys(THEME_PRESETS) as ThemePresetId[]) {
        const key = presetHintKey(id)
        expect(t(key), `${locale}.${key}`).not.toBe(key)
      }
    }
  })
})
