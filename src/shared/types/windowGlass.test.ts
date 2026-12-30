import { describe, expect, it } from 'vitest'
import {
  clampTransparency,
  defaultWindowGlassPrefs,
  normalizeWindowGlassPrefs,
  prefsForStrength,
  sameWindowGlass,
  showsDesktop
} from './windowGlass'

describe('window glass prefs', () => {
  it('starts off, solid and blurred', () => {
    expect(defaultWindowGlassPrefs).toEqual({ strength: 'off', transparency: 0, blur: true })
    expect(normalizeWindowGlassPrefs(undefined)).toEqual(defaultWindowGlassPrefs)
    expect(normalizeWindowGlassPrefs('glass')).toEqual(defaultWindowGlassPrefs)
  })

  it('snaps transparency to 0, 5, 10 or 15', () => {
    expect(clampTransparency(-5)).toBe(0)
    expect(clampTransparency(4)).toBe(5)
    expect(clampTransparency(12)).toBe(10)
    expect(clampTransparency(13)).toBe(15)
    expect(clampTransparency(90)).toBe(15)
    expect(clampTransparency(Number.NaN)).toBe(0)
    expect(clampTransparency('10')).toBe(0)
  })

  it('drops an unknown strength and keeps a known one', () => {
    expect(normalizeWindowGlassPrefs({ strength: 'frosted', transparency: 10 }).strength).toBe('off')
    expect(normalizeWindowGlassPrefs({ strength: 'clear', transparency: 10 }).strength).toBe('clear')
  })

  it('keeps blur on unless it is turned off', () => {
    expect(normalizeWindowGlassPrefs({ blur: false }).blur).toBe(false)
    expect(normalizeWindowGlassPrefs({ blur: 'no' }).blur).toBe(true)
  })

  it('shows nothing through an opaque frame, whatever the slider held', () => {
    const prefs = normalizeWindowGlassPrefs({ strength: 'opaque', transparency: 15 })
    expect(prefs.transparency).toBe(0)
    expect(showsDesktop(prefs)).toBe(false)
  })

  it('gives each strength its starting transparency and keeps the blur choice', () => {
    const current = { strength: 'off', transparency: 5, blur: false } as const
    expect(prefsForStrength('regular', current)).toEqual({ strength: 'regular', transparency: 10, blur: false })
    expect(prefsForStrength('clear', current)).toEqual({ strength: 'clear', transparency: 15, blur: false })
    expect(prefsForStrength('opaque', current)).toEqual({ strength: 'opaque', transparency: 0, blur: false })
    expect(prefsForStrength('off', current)).toEqual({ strength: 'off', transparency: 0, blur: false })
  })

  it('compares every field', () => {
    const a = { strength: 'regular', transparency: 10, blur: true } as const
    expect(sameWindowGlass(a, { ...a })).toBe(true)
    expect(sameWindowGlass(a, { ...a, blur: false })).toBe(false)
    expect(sameWindowGlass(a, { ...a, transparency: 15 })).toBe(false)
    expect(sameWindowGlass(a, { ...a, strength: 'clear' })).toBe(false)
  })
})
