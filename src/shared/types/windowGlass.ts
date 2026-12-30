/**
 * Liquid Glass: how the app frame is drawn, and how much of the desktop the window lets through.
 *
 * `strength` is the look (`<html data-glass>`, styles/liquid-glass.css). `transparency` and
 * `blur` are the window itself: macOS only, where the frame can show the desktop through
 * vibrancy. Reading surfaces (tables, logs, YAML, terminals) stay solid at every setting.
 */
export type GlassStrength = 'off' | 'opaque' | 'regular' | 'clear'

export interface WindowGlassPrefs {
  /** 'off' keeps the flat theme; the others turn the Liquid Glass frame on. */
  strength: GlassStrength
  /** Share of the desktop that shows through the frame, in percent: 0, 5, 10 or 15. */
  transparency: number
  /** Whether what shows through is blurred. */
  blur: boolean
}

export const GLASS_STRENGTHS: readonly GlassStrength[] = ['off', 'opaque', 'regular', 'clear']

/** More than 15% and text on the frame stops being readable over a busy desktop. */
export const TRANSPARENCY_LIMITS = { min: 0, max: 15, step: 5 } as const

/** The transparency a strength starts with when it is picked; the slider can change it after. */
export const GLASS_STRENGTH_TRANSPARENCY: Record<GlassStrength, number> = {
  off: 0,
  opaque: 0,
  regular: 10,
  clear: 15
}

export const defaultWindowGlassPrefs: WindowGlassPrefs = {
  strength: 'off',
  transparency: 0,
  blur: true
}

export function isGlassStrength(value: unknown): value is GlassStrength {
  return typeof value === 'string' && (GLASS_STRENGTHS as readonly string[]).includes(value)
}

export function clampTransparency(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return defaultWindowGlassPrefs.transparency
  const { min, max, step } = TRANSPARENCY_LIMITS
  return Math.min(max, Math.max(min, Math.round(value / step) * step))
}

export function normalizeWindowGlassPrefs(value: unknown): WindowGlassPrefs {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const strength = isGlassStrength(raw.strength) ? raw.strength : defaultWindowGlassPrefs.strength
  return {
    strength,
    // An opaque frame shows nothing through, whatever the slider was left at.
    transparency: strength === 'opaque' ? 0 : clampTransparency(raw.transparency),
    blur: raw.blur !== false
  }
}

/** The prefs a strength card applies: its own starting transparency, the blur choice kept. */
export function prefsForStrength(strength: GlassStrength, current: WindowGlassPrefs): WindowGlassPrefs {
  return normalizeWindowGlassPrefs({
    strength,
    transparency: GLASS_STRENGTH_TRANSPARENCY[strength],
    blur: current.blur
  })
}

/** Whether the window frame lets the desktop through at these prefs. */
export function showsDesktop(prefs: WindowGlassPrefs): boolean {
  return prefs.transparency > 0
}

export const sameWindowGlass = (a: WindowGlassPrefs, b: WindowGlassPrefs): boolean =>
  a.strength === b.strength && a.transparency === b.transparency && a.blur === b.blur
