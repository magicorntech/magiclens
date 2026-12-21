import { useState, type CSSProperties } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import { useThemeStore } from '../../stores/themeStore'
import { useResolvedDarkMode } from '../../stores/useResolvedDarkMode'
import { type ThemePresetDefinition } from '../../theme/schemes'
import { THEME_GROUPS, THEME_PRESETS, type ThemeGroupId, type ThemeTokens } from '../../theme/presets'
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

/** Preview colors come from the preset itself, so each card shows its own theme live. */
function previewVars(t: ThemeTokens): CSSProperties {
  return {
    '--pv-bg': t.surface.background,
    '--pv-sidebar': t.surface.sidebar,
    '--pv-surface': t.surface.surface,
    '--pv-selected': t.surface.surfaceSelected,
    '--pv-border': t.border.subtle,
    '--pv-text': t.text.primary,
    '--pv-muted': t.text.muted,
    '--pv-primary': t.brand.primary,
    '--pv-success': t.semantic.success.solid,
    '--pv-warning': t.semantic.warning.solid,
    '--pv-danger': t.semantic.danger.solid,
    '--pv-info': t.semantic.info.solid,
    '--pv-chart-1': t.chart.series[0],
    '--pv-chart-2': t.chart.series[1],
    '--pv-chart-3': t.chart.series[2]
  } as CSSProperties
}

function ThemePreview({ tokens }: { tokens: ThemeTokens }): React.JSX.Element {
  return (
    <div className="ml-theme-preview" style={previewVars(tokens)} aria-hidden>
      <div className="ml-theme-preview__rail">
        <span className="ml-theme-preview__nav is-active" />
        <span className="ml-theme-preview__nav" />
        <span className="ml-theme-preview__nav" />
        <span className="ml-theme-preview__nav" />
      </div>
      <div className="ml-theme-preview__main">
        <div className="ml-theme-preview__toolbar">
          <span className="ml-theme-preview__title" />
          <span className="ml-theme-preview__button" />
        </div>
        <div className="ml-theme-preview__panel">
          {(['success', 'success', 'info', 'warning', 'danger'] as const).map((tone, i) => (
            <div key={i} className={`ml-theme-preview__row${i === 2 ? ' is-selected' : ''}`}>
              <span className={`ml-theme-preview__dot ml-theme-preview__dot--${tone}`} />
              <span className="ml-theme-preview__cell" style={{ width: `${46 - i * 4}%` }} />
              <span className="ml-theme-preview__cell ml-theme-preview__cell--muted" />
            </div>
          ))}
        </div>
        <div className="ml-theme-preview__chart">
          <span style={{ height: '55%' }} />
          <span style={{ height: '80%' }} />
          <span style={{ height: '40%' }} />
          <span style={{ height: '65%' }} />
          <span style={{ height: '90%' }} />
          <span style={{ height: '50%' }} />
        </div>
      </div>
    </div>
  )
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
                    {preset.name}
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

  const toggle = (id: ThemeGroupId): void =>
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div className="ml-theme-gallery">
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
