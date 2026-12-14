/**
 * Theme selection API on top of the six presets (see presets.ts). The 22 color schemes that
 * lived here before v0.1.37 are gone; stored values are migrated by `migrateLegacyScheme`.
 */
import type { AppPalette } from './palette'
import { hydrateCustomPalette, type CustomThemeColors } from './colorUtils'
import {
  DARK_PRESET_IDS,
  LIGHT_PRESET_IDS,
  THEME_PRESETS,
  normalizeThemeScheme,
  resolveThemeTokens,
  tokensToAppPalette,
  type ThemeFamily,
  type ThemePresetId,
  type ThemeSchemeId,
  type ThemeTokens
} from './presets'

/** Kept as the store's name for "preset or custom". */
export type ColorSchemeId = ThemeSchemeId

export interface ThemePresetDefinition {
  id: ThemePresetId
  name: string
  description: string
  family: ThemeFamily
  tokens: ThemeTokens
}

function definitions(ids: ThemePresetId[]): ThemePresetDefinition[] {
  return ids.map((id) => {
    const tokens = THEME_PRESETS[id]
    return { id, name: tokens.name, description: tokens.description, family: tokens.family, tokens }
  })
}

export const LIGHT_THEME_PRESETS = definitions(LIGHT_PRESET_IDS)
export const DARK_THEME_PRESETS = definitions(DARK_PRESET_IDS)

export function normalizeColorScheme(scheme: unknown, family: ThemeFamily): ColorSchemeId {
  return normalizeThemeScheme(scheme, family)
}

function customPalette(custom: string | CustomThemeColors | undefined, isDark: boolean): CustomThemeColors | undefined {
  if (!custom) return undefined
  return typeof custom === 'string' ? hydrateCustomPalette(custom, undefined, isDark) : custom
}

export function getSchemeTokens(
  scheme: ColorSchemeId,
  isDark: boolean,
  custom?: string | CustomThemeColors
): ThemeTokens {
  return resolveThemeTokens(scheme, isDark, customPalette(custom, isDark))
}

export function getSchemePalette(
  scheme: ColorSchemeId,
  isDark: boolean,
  custom?: string | CustomThemeColors
): AppPalette {
  return tokensToAppPalette(getSchemeTokens(scheme, isDark, custom))
}

export function getModePalette(
  isDark: boolean,
  lightScheme: ColorSchemeId,
  darkScheme: ColorSchemeId,
  customLight?: string | CustomThemeColors,
  customDark?: string | CustomThemeColors
): AppPalette {
  return isDark
    ? getSchemePalette(darkScheme, true, customDark)
    : getSchemePalette(lightScheme, false, customLight)
}
