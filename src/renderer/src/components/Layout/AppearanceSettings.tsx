import type { CSSProperties } from 'react'
import { Button, Tooltip } from 'antd'
import { RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UiFontId, UiFontWeightId, UiTextContrastId } from '@shared/types/app'
import { UI_FONT_STACKS, type UiEmphasisId } from '@shared/types/uiTypography'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { useThemeStore, type ThemeFamily, type ThemeMode } from '../../stores/themeStore'
import { useResolvedDarkMode } from '../../stores/useResolvedDarkMode'
import {
  DEFAULT_PRESET,
  THEME_GROUPS,
  THEME_PRESETS,
  type ThemeGroupId,
  type ThemePresetId,
  type ThemeTokens
} from '../../theme/presets'
import { getSchemeTokens } from '../../theme/schemes'
import { Icon } from '../ui/Icon'
import { CustomThemeEditor } from './CustomThemeEditor'
import { SettingsRow, SettingsSection, SettingsSelectRow } from './SettingsPrimitives'
import { WindowGlassSettings } from './WindowGlassSettings'

const FONT_OPTION_IDS: UiFontId[] = ['default', 'system', 'manrope', 'plusJakartaSans', 'outfit', 'sora']

const MODES: ThemeMode[] = ['system', 'light', 'dark']

const MODE_LABEL_KEYS: Record<ThemeMode, string> = {
  system: 'settings.appearance.modeSystem',
  light: 'settings.appearance.modeLight',
  dark: 'settings.appearance.modeDark'
}

const FAMILY_TITLE_KEYS: Record<ThemeFamily, string> = {
  light: 'settings.appearance.lightThemes',
  dark: 'settings.appearance.darkThemes'
}

const GROUP_LABEL_KEYS: Record<ThemeGroupId, string> = {
  light: 'settings.appearance.lightThemes',
  pastel: 'settings.appearance.pastelThemes',
  dark: 'settings.appearance.darkThemes'
}

/** The one-line description of a preset: `settings.appearance.presetCloud` for `cloud`. */
export function presetHintKey(id: ThemePresetId): string {
  return `settings.appearance.preset${id.charAt(0).toUpperCase()}${id.slice(1)}`
}

/** A miniature of the window in one theme: sidebar, two lines of text and an accent. */
function ModePane({ tokens }: { tokens: ThemeTokens }): React.JSX.Element {
  const colors = {
    '--pv-bg': tokens.surface.background,
    '--pv-side': tokens.surface.sidebar,
    '--pv-text': tokens.text.primary,
    '--pv-muted': tokens.text.muted,
    '--pv-accent': tokens.brand.primary
  } as CSSProperties
  return (
    <span className="ml-mode-card__pane" style={colors}>
      <span className="ml-mode-card__side" />
      <span className="ml-mode-card__page">
        <span className="ml-mode-card__line" />
        <span className="ml-mode-card__line ml-mode-card__line--short" />
        <span className="ml-mode-card__accent" />
      </span>
    </span>
  )
}

/** System, Light or Dark. Each card shows the theme that mode puts on screen; System shows both. */
function ThemeModeCards(): React.JSX.Element {
  const { t } = useTranslation()
  const mode = useThemeStore((s) => s.mode)
  const setMode = useThemeStore((s) => s.setMode)
  const lightScheme = useThemeStore((s) => s.lightScheme)
  const darkScheme = useThemeStore((s) => s.darkScheme)
  const customLight = useThemeStore((s) => s.customPaletteLight)
  const customDark = useThemeStore((s) => s.customPaletteDark)
  const light = getSchemeTokens(lightScheme, false, customLight)
  const dark = getSchemeTokens(darkScheme, true, customDark)

  return (
    <div className="ml-mode-cards" role="group" aria-label={t('settings.appearance.modeTitle')}>
      {MODES.map((value) => {
        const selected = mode === value
        return (
          <button
            key={value}
            type="button"
            className={`ml-mode-card${selected ? ' is-selected' : ''}`}
            aria-pressed={selected}
            onClick={() => setMode(value)}
          >
            <span className="ml-mode-card__preview" aria-hidden>
              {value === 'dark' ? null : <ModePane tokens={light} />}
              {value === 'light' ? null : <ModePane tokens={dark} />}
            </span>
            <span className="ml-mode-card__label">{t(MODE_LABEL_KEYS[value])}</span>
          </button>
        )
      })}
    </div>
  )
}

/** The name of the theme a mode uses: a preset's, a saved custom theme's, or "Custom". */
function useSchemeName(family: ThemeFamily): string {
  const { t } = useTranslation()
  const scheme = useThemeStore((s) => (family === 'dark' ? s.darkScheme : s.lightScheme))
  const saved = useThemeStore((s) => (family === 'dark' ? s.customThemesDark : s.customThemesLight))
  const activeId = useThemeStore((s) =>
    family === 'dark' ? s.activeCustomThemeIdDark : s.activeCustomThemeIdLight
  )
  if (scheme !== 'custom') return THEME_PRESETS[scheme].name
  return saved.find((theme) => theme.id === activeId)?.name ?? t('common.custom')
}

/**
 * The presets of one mode as swatches: the page colour on the left half, the accent on the
 * right. A pick applies at once; if the app is pinned to the other mode it follows, so the
 * choice is on screen.
 */
function ThemeSwatches({ family }: { family: ThemeFamily }): React.JSX.Element {
  const { t } = useTranslation()
  const mode = useThemeStore((s) => s.mode)
  const setMode = useThemeStore((s) => s.setMode)
  const scheme = useThemeStore((s) => (family === 'dark' ? s.darkScheme : s.lightScheme))
  const setLightScheme = useThemeStore((s) => s.setLightScheme)
  const setDarkScheme = useThemeStore((s) => s.setDarkScheme)

  const pick = (id: ThemePresetId): void => {
    if (family === 'dark') setDarkScheme(id)
    else setLightScheme(id)
    if (mode !== 'system' && mode !== family) setMode(family)
  }

  return (
    <div className="ml-palette">
      {THEME_GROUPS.filter((group) => group.family === family).map((group) => (
        <div key={group.id} className="ml-palette__group" role="group" aria-label={t(GROUP_LABEL_KEYS[group.id])}>
          {group.ids.map((id) => {
            const tokens = THEME_PRESETS[id]
            const selected = scheme === id
            const colors = {
              '--sw-page': tokens.surface.background,
              '--sw-accent': tokens.brand.primary
            } as CSSProperties
            return (
              <Tooltip
                key={id}
                title={
                  <>
                    <span className="ml-palette-tip__name">{tokens.name}</span>
                    {t(presetHintKey(id))}
                  </>
                }
              >
                <button
                  type="button"
                  className={`ml-palette__swatch${selected ? ' is-selected' : ''}`}
                  style={colors}
                  aria-pressed={selected}
                  aria-label={tokens.name}
                  onClick={() => pick(id)}
                />
              </Tooltip>
            )
          })}
        </div>
      ))}
    </div>
  )
}

/** Settings › Appearance: mode, themes and Liquid Glass on one side, text on the other. */
export function AppearanceSettings(): React.JSX.Element {
  const { t } = useTranslation()
  const isDark = useResolvedDarkMode()
  const uiTypography = useDisplaySettingsStore((s) => s.uiTypography)
  const setUiTypography = useDisplaySettingsStore((s) => s.setUiTypography)
  const lightScheme = useThemeStore((s) => s.lightScheme)
  const darkScheme = useThemeStore((s) => s.darkScheme)
  const setLightScheme = useThemeStore((s) => s.setLightScheme)
  const setDarkScheme = useThemeStore((s) => s.setDarkScheme)
  const lightName = useSchemeName('light')
  const darkName = useSchemeName('dark')
  const isDefault = lightScheme === DEFAULT_PRESET.light && darkScheme === DEFAULT_PRESET.dark

  const resetLabel = t('settings.appearance.resetThemes', {
    light: THEME_PRESETS[DEFAULT_PRESET.light].name,
    dark: THEME_PRESETS[DEFAULT_PRESET.dark].name
  })

  const resetThemes = (): void => {
    setLightScheme(DEFAULT_PRESET.light)
    setDarkScheme(DEFAULT_PRESET.dark)
  }

  return (
    <>
      <div className="ml-settings-columns">
        <div className="ml-settings-columns__col">
          <SettingsSection
            title={t('settings.appearance.themesTitle')}
            description={t('settings.appearance.themesHint')}
            actions={
              <Tooltip title={resetLabel}>
                <Button
                  type="text"
                  size="small"
                  aria-label={resetLabel}
                  icon={<Icon icon={RotateCcw} variant="detail" />}
                  disabled={isDefault}
                  onClick={resetThemes}
                />
              </Tooltip>
            }
          >
            <SettingsRow stacked title={t('settings.appearance.modeTitle')} control={<ThemeModeCards />} />
            <SettingsRow
              stacked
              title={t(FAMILY_TITLE_KEYS.light)}
              description={lightName}
              control={<ThemeSwatches family="light" />}
            />
            <SettingsRow
              stacked
              title={t(FAMILY_TITLE_KEYS.dark)}
              description={darkName}
              control={<ThemeSwatches family="dark" />}
            />
            <WindowGlassSettings />
          </SettingsSection>
        </div>

        <div className="ml-settings-columns__col">
          <SettingsSection title={t('settings.appearance.typographyTitle')}>
            <SettingsSelectRow
              title={t('settings.appearance.font')}
              value={uiTypography.font}
              onChange={(value: UiFontId) => void setUiTypography({ font: value })}
              options={FONT_OPTION_IDS.map((id) => ({
                value: id,
                label: <span style={{ fontFamily: UI_FONT_STACKS[id] }}>{t(`settings.appearance.font_${id}`)}</span>
              }))}
            />
            <SettingsSelectRow
              title={t('settings.appearance.weight')}
              value={uiTypography.weight}
              onChange={(value: UiFontWeightId) => void setUiTypography({ weight: value })}
              options={[
                { value: 'regular', label: t('settings.appearance.weightRegular') },
                { value: 'medium', label: t('settings.appearance.weightMedium') },
                { value: 'semibold', label: t('settings.appearance.weightSemibold') }
              ]}
            />
            <SettingsSelectRow
              title={t('settings.appearance.emphasis')}
              description={t('settings.appearance.emphasisHint')}
              value={uiTypography.emphasis}
              onChange={(value: UiEmphasisId) => void setUiTypography({ emphasis: value })}
              options={[
                { value: 'soft', label: t('settings.appearance.emphasisSoft') },
                { value: 'balanced', label: t('settings.appearance.emphasisBalanced') },
                { value: 'strong', label: t('settings.appearance.emphasisStrong') }
              ]}
            />
            <SettingsSelectRow
              title={t('settings.appearance.contrast')}
              value={uiTypography.contrast}
              onChange={(value: UiTextContrastId) => void setUiTypography({ contrast: value })}
              options={[
                { value: 'soft', label: t('settings.appearance.contrastSoft') },
                { value: 'normal', label: t('settings.appearance.contrastNormal') },
                { value: 'bright', label: t('settings.appearance.contrastBright') }
              ]}
            />
          </SettingsSection>
        </div>
      </div>

      <SettingsSection
        title={t('settings.appearance.customThemesTitle')}
        description={t('settings.appearance.customThemesHint', {
          mode: t(isDark ? 'settings.appearance.modeDark' : 'settings.appearance.modeLight')
        })}
      >
        <CustomThemeEditor isDark={isDark} />
      </SettingsSection>
    </>
  )
}
