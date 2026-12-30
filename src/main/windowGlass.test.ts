import { describe, expect, it, vi } from 'vitest'
import type { WindowGlassPrefs } from '@shared/types/windowGlass'
import { applyWindowGlass, createdTransparent, windowGlassOptions } from './windowGlass'

const off: WindowGlassPrefs = { strength: 'off', transparency: 0, blur: true }
const plain: WindowGlassPrefs = { strength: 'off', transparency: 10, blur: true }
const liquid: WindowGlassPrefs = { strength: 'regular', transparency: 10, blur: true }
const unblurred: WindowGlassPrefs = { strength: 'clear', transparency: 15, blur: false }

function fakeWindow() {
  return { setBackgroundColor: vi.fn(), setVibrancy: vi.fn() }
}

describe('windowGlassOptions', () => {
  it('adds nothing on Windows and Linux', () => {
    expect(windowGlassOptions(liquid, 'win32')).toEqual({})
    expect(windowGlassOptions(liquid, 'linux')).toEqual({})
  })

  it('keeps a solid macOS window ready for a later switch', () => {
    expect(windowGlassOptions(off, 'darwin')).toEqual({ vibrancy: 'under-window', visualEffectState: 'active' })
  })

  it('blurs the desktop behind a see-through macOS window', () => {
    expect(windowGlassOptions(plain, 'darwin')).toEqual({
      backgroundColor: '#00000000',
      vibrancy: 'under-window',
      visualEffectState: 'active'
    })
    expect(windowGlassOptions(liquid, 'darwin').vibrancy).toBe('hud')
  })

  it('opens a transparent window when blur is off', () => {
    expect(windowGlassOptions(unblurred, 'darwin')).toEqual({
      backgroundColor: '#00000000',
      transparent: true,
      visualEffectState: 'active'
    })
    expect(createdTransparent(unblurred, 'darwin')).toBe(true)
    expect(createdTransparent(liquid, 'darwin')).toBe(false)
    expect(createdTransparent(unblurred, 'win32')).toBe(false)
  })
})

describe('applyWindowGlass', () => {
  it('only repaints the background off macOS', () => {
    const window = fakeWindow()
    applyWindowGlass(window, liquid, '#101012', { platform: 'win32', createdTransparent: false })
    expect(window.setVibrancy).not.toHaveBeenCalled()
    expect(window.setBackgroundColor).toHaveBeenCalledWith('#101012')
  })

  it('turns vibrancy on and clears the background', () => {
    const window = fakeWindow()
    applyWindowGlass(window, liquid, '#101012', { platform: 'darwin', createdTransparent: false })
    expect(window.setVibrancy).toHaveBeenCalledWith('hud')
    expect(window.setBackgroundColor).toHaveBeenCalledWith('#00000000')
  })

  it('goes back to a solid window when transparency is 0', () => {
    const window = fakeWindow()
    applyWindowGlass(window, off, '#101012', { platform: 'darwin', createdTransparent: false })
    expect(window.setVibrancy).toHaveBeenCalledWith(null)
    expect(window.setBackgroundColor).toHaveBeenCalledWith('#101012')
  })

  it('stays solid without blur until a window is opened transparent', () => {
    const solid = fakeWindow()
    applyWindowGlass(solid, unblurred, '#101012', { platform: 'darwin', createdTransparent: false })
    expect(solid.setBackgroundColor).toHaveBeenCalledWith('#101012')

    const transparent = fakeWindow()
    applyWindowGlass(transparent, unblurred, '#101012', { platform: 'darwin', createdTransparent: true })
    expect(transparent.setVibrancy).toHaveBeenCalledWith(null)
    expect(transparent.setBackgroundColor).toHaveBeenCalledWith('#00000000')
  })
})
