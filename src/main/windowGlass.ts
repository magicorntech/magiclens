import type { BrowserWindow, BrowserWindowConstructorOptions } from 'electron'
import type { WindowGlassPrefs } from '@shared/types/windowGlass'

const CLEAR = '#00000000'

type GlassOptions = Pick<
  BrowserWindowConstructorOptions,
  'backgroundColor' | 'transparent' | 'vibrancy' | 'visualEffectState'
>

/**
 * `under-window` neutralises the desktop before the renderer paints its tint, which suits a plain
 * transparency setting. `hud` keeps more of the desktop's colour at the same opacity, which is
 * what the Liquid Glass frame wants.
 */
function material(glass: WindowGlassPrefs): 'hud' | 'under-window' {
  return glass.strength === 'regular' || glass.strength === 'clear' ? 'hud' : 'under-window'
}

/** What a new main window needs on top of its usual options to let the desktop through. */
export function windowGlassOptions(glass: WindowGlassPrefs, platform: NodeJS.Platform): GlassOptions {
  // Windows and Linux keep a solid frame: neither has a material that stays readable under text.
  if (platform !== 'darwin') return {}
  // `visualEffectState` can only be set at creation, so every window gets it: the blur then stays
  // while the window is in the background, should transparency be turned on later.
  if (glass.transparency === 0) return { vibrancy: 'under-window', visualEffectState: 'active' }
  return glass.blur
    ? { backgroundColor: CLEAR, vibrancy: material(glass), visualEffectState: 'active' }
    : { backgroundColor: CLEAR, transparent: true, visualEffectState: 'active' }
}

/** Whether a window created with these prefs can show the desktop without a blur behind it. */
export function createdTransparent(glass: WindowGlassPrefs, platform: NodeJS.Platform): boolean {
  return windowGlassOptions(glass, platform).transparent === true
}

type GlassWindow = Pick<BrowserWindow, 'setBackgroundColor' | 'setVibrancy'>

/**
 * Brings an open window to the setting. A window opened without `transparent` cannot show the
 * desktop unblurred (clearing its background would show black), so that combination stays solid
 * until the next launch.
 */
export function applyWindowGlass(
  window: GlassWindow,
  glass: WindowGlassPrefs,
  solidBackground: string,
  options: { platform: NodeJS.Platform; createdTransparent: boolean }
): void {
  if (options.platform !== 'darwin') {
    window.setBackgroundColor(solidBackground)
    return
  }
  if (glass.transparency > 0 && glass.blur) {
    window.setVibrancy(material(glass))
    window.setBackgroundColor(CLEAR)
    return
  }
  window.setVibrancy(null)
  window.setBackgroundColor(glass.transparency > 0 && options.createdTransparent ? CLEAR : solidBackground)
}
