import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { WindowGlassPrefs } from '@shared/types/windowGlass'
import { WINDOW_GLASS_STORAGE_KEY, windowGlassAttributes, windowGlassMode } from './windowGlass'

const off: WindowGlassPrefs = { strength: 'off', transparency: 0, blur: true }
const liquid: WindowGlassPrefs = { strength: 'regular', transparency: 10, blur: true }

describe('window glass on <html>', () => {
  it('leaves nothing behind when the setting is off', () => {
    expect(windowGlassAttributes(off, 'ml-platform-mac')).toEqual({
      glass: null,
      windowGlass: null,
      windowBlur: null,
      opacity: null
    })
  })

  it('lets the desktop through on macOS only', () => {
    expect(windowGlassMode(liquid, 'ml-platform-mac')).toBe('native')
    expect(windowGlassMode(liquid, 'ml-platform-win')).toBeNull()
    expect(windowGlassMode(liquid, 'ml-platform-linux')).toBeNull()
  })

  it('keeps the look on every platform', () => {
    expect(windowGlassAttributes(liquid, 'ml-platform-win')).toEqual({
      glass: 'regular',
      windowGlass: null,
      windowBlur: null,
      opacity: null
    })
  })

  it('writes the tint opacity and the blur choice on macOS', () => {
    expect(windowGlassAttributes(liquid, 'ml-platform-mac')).toEqual({
      glass: 'regular',
      windowGlass: 'native',
      windowBlur: 'on',
      opacity: '90%'
    })
    expect(windowGlassAttributes({ ...liquid, transparency: 15, blur: false }, 'ml-platform-mac')).toMatchObject({
      windowBlur: 'off',
      opacity: '85%'
    })
  })

  it('keeps a solid frame for an opaque strength', () => {
    const opaque: WindowGlassPrefs = { strength: 'opaque', transparency: 0, blur: true }
    expect(windowGlassAttributes(opaque, 'ml-platform-mac')).toMatchObject({ glass: 'opaque', windowGlass: null })
  })
})

describe('theme-boot.js', () => {
  const src = readFileSync(resolve(__dirname, '../../public/theme-boot.js'), 'utf8')

  it('reads the copy of the setting this module keeps', () => {
    expect(src).toContain(`localStorage.getItem('${WINDOW_GLASS_STORAGE_KEY}')`)
  })

  it('sets the attributes liquid-glass.css reads', () => {
    for (const attribute of ['data-glass', 'data-window-glass', 'data-window-blur', '--ml-window-opacity']) {
      expect(src).toContain(attribute)
    }
  })
})
