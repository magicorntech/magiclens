// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WindowGlassPrefs } from '@shared/types/windowGlass'
import i18n from '../../i18n'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { WindowGlassSettings } from './WindowGlassSettings'

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
}

const setWindowGlass = vi.fn(async () => undefined)

function show(glass: WindowGlassPrefs, platformClass = 'ml-platform-mac'): void {
  useDisplaySettingsStore.setState({ windowGlass: glass, setWindowGlass })
  render(<WindowGlassSettings platformClass={platformClass} />)
}

describe('Window glass settings', () => {
  beforeEach(() => {
    void i18n.changeLanguage('en')
    setWindowGlass.mockClear()
  })

  afterEach(cleanup)

  it('marks the strength in use', () => {
    show({ strength: 'regular', transparency: 10, blur: true })
    expect(screen.getByRole('button', { name: 'Liquid Glass' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Opaque' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('has no button for off: it is the state with no strength chosen', () => {
    show({ strength: 'off', transparency: 0, blur: true })
    expect(screen.queryByRole('button', { name: 'Off' })).toBeNull()
    for (const name of ['Opaque', 'Liquid Glass', 'More transparent']) {
      expect(screen.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('false')
    }
  })

  it('picks a strength with its starting transparency and keeps the blur choice', () => {
    show({ strength: 'off', transparency: 0, blur: false })
    fireEvent.click(screen.getByRole('button', { name: 'More transparent' }))
    expect(setWindowGlass).toHaveBeenCalledWith({ strength: 'clear', transparency: 15, blur: false })
  })

  it('turns the glass off when the strength in use is pressed again', () => {
    show({ strength: 'clear', transparency: 15, blur: true })
    fireEvent.click(screen.getByRole('button', { name: 'More transparent' }))
    expect(setWindowGlass).toHaveBeenCalledWith({ strength: 'off', transparency: 0, blur: true })
  })

  it('shows the transparency under its label', () => {
    show({ strength: 'regular', transparency: 10, blur: true })
    expect(screen.getByText('10%')).toBeTruthy()
    cleanup()
    show({ strength: 'off', transparency: 0, blur: true })
    expect(screen.getByText('Off')).toBeTruthy()
  })

  it('switches blur', () => {
    show({ strength: 'regular', transparency: 10, blur: true })
    fireEvent.click(screen.getByRole('switch'))
    expect(setWindowGlass).toHaveBeenCalledWith({ blur: false })
  })

  it('locks the window controls an opaque frame cannot use', () => {
    show({ strength: 'opaque', transparency: 0, blur: true })
    expect(screen.getByText('Opaque keeps the frame solid.')).toBeTruthy()
    expect(screen.getByRole('slider').getAttribute('aria-disabled')).toBe('true')
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true)
  })

  it('leaves the window controls out where the window cannot show the desktop', () => {
    show({ strength: 'regular', transparency: 10, blur: true }, 'ml-platform-win')
    expect(screen.getByRole('button', { name: 'Liquid Glass' })).toBeTruthy()
    expect(screen.queryByText('Transparency')).toBeNull()
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('has every string in each locale', () => {
    const keys = Object.keys(i18n.getResourceBundle('en', 'translation').settings.appearance).filter((key) =>
      key.startsWith('glass')
    )
    expect(keys.length).toBe(9)
    for (const locale of ['tr', 'de', 'fr', 'ja', 'ko', 'zh']) {
      const bundle = i18n.getResourceBundle(locale, 'translation').settings.appearance
      for (const key of keys) expect(bundle[key], `${locale}.${key}`).toBeTruthy()
    }
  })
})
