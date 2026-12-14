import { useMemo } from 'react'
import { getModePalette, getSchemeTokens } from '../theme/schemes'
import type { ThemeTokens } from '../theme/presets'
import { useThemeStore } from './themeStore'
import { useResolvedDarkMode } from './useResolvedDarkMode'

export function useAppPalette() {
  const isDark = useResolvedDarkMode()
  const lightScheme = useThemeStore((s) => s.lightScheme)
  const darkScheme = useThemeStore((s) => s.darkScheme)
  const customPaletteLight = useThemeStore((s) => s.customPaletteLight)
  const customPaletteDark = useThemeStore((s) => s.customPaletteDark)
  return useMemo(
    () => getModePalette(isDark, lightScheme, darkScheme, customPaletteLight, customPaletteDark),
    [isDark, lightScheme, darkScheme, customPaletteLight, customPaletteDark]
  )
}

/** Full token set of the theme on screen (charts, canvases and other non-CSS consumers). */
export function useThemeTokens(): ThemeTokens {
  const isDark = useResolvedDarkMode()
  const scheme = useThemeStore((s) => (isDark ? s.darkScheme : s.lightScheme))
  const custom = useThemeStore((s) => (isDark ? s.customPaletteDark : s.customPaletteLight))
  return useMemo(() => getSchemeTokens(scheme, isDark, custom), [scheme, isDark, custom])
}
