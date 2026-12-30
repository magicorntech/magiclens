/**
 * Puts the Liquid Glass setting on <html>, where styles/liquid-glass.css reads it:
 *
 *   data-glass="opaque|regular|clear"   the frame's look (absent when off)
 *   data-window-glass="native"          the window lets the desktop through (macOS only)
 *   data-window-blur="on|off"           whether what shows through is blurred
 *   --ml-window-opacity                 how solid the frame's tint is, in percent
 *
 * public/theme-boot.js sets the same before the first paint, from the copy this keeps in
 * localStorage (the setting itself lives in the main process, which needs it to open the window).
 */
import { showsDesktop, type WindowGlassPrefs } from '@shared/types/windowGlass'
import { PLATFORM_CLASS } from './windowChrome'

export const WINDOW_GLASS_STORAGE_KEY = 'magiclens-window-glass'

export type WindowGlassMode = 'native' | null

/**
 * 'native' where the window can show the desktop: the macOS app, through vibrancy. Null where the
 * frame stays solid: Windows and Linux, and any platform with transparency at 0.
 */
export function windowGlassMode(prefs: WindowGlassPrefs, platformClass: string = PLATFORM_CLASS): WindowGlassMode {
  return platformClass === 'ml-platform-mac' && showsDesktop(prefs) ? 'native' : null
}

/** The attributes and properties for these prefs; null means "remove it". */
export function windowGlassAttributes(
  prefs: WindowGlassPrefs,
  platformClass: string = PLATFORM_CLASS
): { glass: string | null; windowGlass: string | null; windowBlur: string | null; opacity: string | null } {
  const mode = windowGlassMode(prefs, platformClass)
  return {
    glass: prefs.strength === 'off' ? null : prefs.strength,
    windowGlass: mode,
    windowBlur: mode ? (prefs.blur ? 'on' : 'off') : null,
    opacity: mode ? `${100 - prefs.transparency}%` : null
  }
}

function setAttribute(root: HTMLElement, name: string, value: string | null): void {
  if (value === null) root.removeAttribute(name)
  else root.setAttribute(name, value)
}

export function applyWindowGlassToDocument(prefs: WindowGlassPrefs): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const attrs = windowGlassAttributes(prefs)
  setAttribute(root, 'data-glass', attrs.glass)
  setAttribute(root, 'data-window-glass', attrs.windowGlass)
  setAttribute(root, 'data-window-blur', attrs.windowBlur)
  if (attrs.opacity) root.style.setProperty('--ml-window-opacity', attrs.opacity)
  else root.style.removeProperty('--ml-window-opacity')
  // theme-boot.js paints <html> with the theme background inline; a see-through frame clears it.
  root.style.backgroundColor = attrs.windowGlass ? 'transparent' : 'var(--ml-bg-layout)'
  try {
    localStorage.setItem(WINDOW_GLASS_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    /* Storage unavailable: the next launch paints solid until React applies the setting. */
  }
}
