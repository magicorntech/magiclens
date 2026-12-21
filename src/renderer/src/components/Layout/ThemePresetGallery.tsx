import { useState, type CSSProperties } from 'react'
import { Button } from 'antd'
import { Check, ChevronRight, Moon, RotateCcw, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import { useThemeStore } from '../../stores/themeStore'
import { useResolvedDarkMode } from '../../stores/useResolvedDarkMode'
import { type ThemePresetDefinition } from '../../theme/schemes'
import { DEFAULT_PRESET, THEME_GROUPS, THEME_PRESETS, type ThemeGroupId } from '../../theme/presets'
import { ThemePreview } from './ThemePreview'
import './themePresetGallery.css'

const DESCRIPTION_KEY: Record<string, string> = {
  cloud: 'settings.appearance.presetCloud',
  slate: 'settings.appearance.presetSlate',
  lavender: 'settings.appearance.presetLavender',
  midnight: 'settings.appearance.presetMidnight',
  graphite: 'settings.appearance.presetGraphite',
  ocean: 'settings.appearance.presetOcean',
  dune: 'settings.appearance.presetDune',
  arctic: 'settings.appearance.presetArctic',
  contrast: 'settings.appearance.presetContrast',
  onyx: 'settings.appearance.presetOnyx',
  forest: 'settings.appearance.presetForest',
  plum: 'settings.appearance.presetPlum',
  espresso: 'settings.appearance.presetEspresso',
  peach: 'settings.appearance.presetPeach',
  mint: 'settings.appearance.presetMint',
  sky: 'settings.appearance.presetSky',
  rose: 'settings.appearance.presetRose',
  butter: 'settings.appearance.presetButter',
  dusk: 'settings.appearance.presetDusk'
}

const GROUP_LABEL: Record<ThemeGroupId, string> = {
  light: 'settings.appearance.lightThemes',
  pastel: 'settings.appearance.pastelThemes',
  dark: 'settings.appearance.darkThemes'
}

const GROUPS = THEME_GROUPS.map((group) => ({
  ...group,
  presets: group.ids.map(
    (id): ThemePresetDefinition => ({
      id,
      name: THEME_PRESETS[id].name,
      description: THEME_PRESETS[id].description,
      family: THEME_PRESETS[id].family,
      tokens: THEME_PRESETS[id]
    })
  )
}))

function PresetGroup({
  group,
  selectedId,
  inUse,
  open,
  onToggle,
  onSelect
}: {
  group: (typeof GROUPS)[number]
  selectedId: string
  /** This group's family is the one on screen now; the other family's pick is only saved. */
  inUse: boolean
  open: boolean
  onToggle: () => void
  onSelect: (preset: ThemePresetDefinition) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const label = t(GROUP_LABEL[group.id])
  const current = group.presets.find((p) => p.id === selectedId)
  const panelId = `ml-theme-group-${group.id}`
  const modeLabel = t(group.family === 'dark' ? 'settings.appearance.modeDark' : 'settings.appearance.modeLight')
  const pickClass = inUse ? 'is-selected' : 'is-saved'
  return (
    <section className={`ml-theme-gallery__family${open ? ' is-open' : ''}`} aria-label={label}>
      <button
        type="button"
        className="ml-theme-gallery__family-head"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <Icon icon={ChevronRight} size={14} className="ml-theme-gallery__chevron" />
        <h4>{label}</h4>
        <span className="ml-theme-gallery__count">{t('settings.appearance.themeCount', { count: group.presets.length })}</span>
        <span className="ml-theme-gallery__swatches" aria-hidden>
          {group.presets.map((p) => (
            <span
              key={p.id}
              className={p.id === selectedId ? pickClass : undefined}
              style={{ background: p.tokens.surface.background, borderColor: p.tokens.brand.primary } as CSSProperties}
            />
          ))}
        </span>
        <span className="ml-theme-gallery__hint">
          {current
            ? inUse
              ? t('settings.appearance.themeCurrent', { name: current.name })
              : t('settings.appearance.themeSavedFor', { mode: modeLabel, name: current.name })
            : t('settings.appearance.themeUsedFor', { mode: modeLabel })}
        </span>
      </button>
      {open ? (
        <div id={panelId} className="ml-theme-gallery__grid" role="radiogroup" aria-label={label}>
          {group.presets.map((preset) => {
            const selected = preset.id === selectedId
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`ml-theme-card${selected ? ` ${pickClass}` : ''}`}
                onClick={() => onSelect(preset)}
              >
                <ThemePreview tokens={preset.tokens} />
                <span className="ml-theme-card__meta">
                  <span className="ml-theme-card__name">
                    <span className="ml-theme-card__title">
                      <span
                        className="ml-theme-card__family"
                        title={t(preset.family === 'dark' ? 'settings.appearance.modeDark' : 'settings.appearance.modeLight')}
                      >
                        <Icon icon={preset.family === 'dark' ? Moon : Sun} size={12} />
                      </span>
                      {preset.name}
                    </span>
                    {selected && inUse ? (
                      <span className="ml-theme-card__badge">
                        <Icon icon={Check} size={12} />
                        {t('settings.appearance.themeActive')}
                      </span>
                    ) : null}
                    {selected && !inUse ? (
                      <span className="ml-theme-card__badge ml-theme-card__badge--saved">
                        {t('settings.appearance.themeForMode', { mode: modeLabel })}
                      </span>
                    ) : null}
                  </span>
                  <span className="ml-theme-card__desc">{t(DESCRIPTION_KEY[preset.id])}</span>
                </span>
              </button>
            )
          })}
        </div>
      ) : null}
    </section>
  )
}

/**
 * Theme cards in collapsible Light / Pastel / Dark groups. Groups holding a chosen theme start
 * open. Picking a card applies it at once; if the app is pinned to the other mode, it switches
 * to this card's mode so the choice is visible.
 */
export function ThemePresetGallery(): React.JSX.Element {
  const { t } = useTranslation()
  const mode = useThemeStore((s) => s.mode)
  const lightScheme = useThemeStore((s) => s.lightScheme)
  const darkScheme = useThemeStore((s) => s.darkScheme)
  const setLightScheme = useThemeStore((s) => s.setLightScheme)
  const setDarkScheme = useThemeStore((s) => s.setDarkScheme)
  const setMode = useThemeStore((s) => s.setMode)
  const activeFamily = useResolvedDarkMode() ? 'dark' : 'light'
  const [openGroups, setOpenGroups] = useState<Set<ThemeGroupId>>(
    () => new Set(GROUPS.filter((g) => g.ids.some((id) => id === lightScheme || id === darkScheme)).map((g) => g.id))
  )

  const select = (preset: ThemePresetDefinition): void => {
    if (preset.family === 'dark') setDarkScheme(preset.id)
    else setLightScheme(preset.id)
    if (mode !== 'system' && mode !== preset.family) setMode(preset.family)
  }

  const resetToDefaults = (): void => {
    setLightScheme(DEFAULT_PRESET.light)
    setDarkScheme(DEFAULT_PRESET.dark)
  }
  const isDefault = lightScheme === DEFAULT_PRESET.light && darkScheme === DEFAULT_PRESET.dark

  const toggle = (id: ThemeGroupId): void =>
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div className="ml-theme-gallery">
      <div className="ml-theme-gallery__toolbar">
        <Button size="small" type="text" icon={<Icon icon={RotateCcw} size={14} />} disabled={isDefault} onClick={resetToDefaults}>
          {t('settings.appearance.resetThemes', { light: THEME_PRESETS.cloud.name, dark: THEME_PRESETS.midnight.name })}
        </Button>
      </div>
      {GROUPS.map((group) => (
        <PresetGroup
          key={group.id}
          group={group}
          selectedId={group.family === 'dark' ? darkScheme : lightScheme}
          inUse={group.family === activeFamily}
          open={openGroups.has(group.id)}
          onToggle={() => toggle(group.id)}
          onSelect={select}
        />
      ))}
    </div>
  )
}
