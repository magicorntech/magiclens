import { useEffect, useMemo, useState } from 'react'
import { Button, ColorPicker, Input } from 'antd'
import type { AggregationColor } from 'antd/es/color-picker/color'
import { AlertTriangle, Check, Info, RotateCcw, Save, Sparkles, Trash2, Undo2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import { useThemeStore, type ThemeFamily } from '../../stores/themeStore'
import { resolveThemeTokens } from '../../theme/presets'
import { DEFAULT_CUSTOM_DARK, DEFAULT_CUSTOM_LIGHT, normalizeHex, type CustomThemeColors } from '../../theme/colorUtils'
import { analyzeCustomPalette, improveCustomPalette, type CustomPaletteIssue } from '../../theme/customTheme'
import { deriveSemanticTokens } from '../../theme/semanticTokens'
import { ThemePreview } from './ThemePreview'
import './themePresetGallery.css'

const SLOTS = [
  ['accent', 'settings.appearance.customAccent'],
  ['background', 'settings.appearance.customBackground'],
  ['surface', 'settings.appearance.customSurface'],
  ['sidebar', 'settings.appearance.customSidebar']
] as const

const samePalette = (a: CustomThemeColors, b: CustomThemeColors): boolean =>
  (Object.keys(a) as (keyof CustomThemeColors)[]).every((k) => normalizeHex(a[k]) === normalizeHex(b[k]))

function CustomCard({
  name,
  palette,
  isDark,
  selected,
  onSelect
}: {
  name: string
  palette: CustomThemeColors
  isDark: boolean
  selected: boolean
  onSelect: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const tokens = useMemo(() => resolveThemeTokens('custom', isDark, palette), [isDark, palette])
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className={`ml-theme-card${selected ? ' is-selected' : ''}`}
      onClick={onSelect}
    >
      <ThemePreview tokens={tokens} />
      <span className="ml-theme-card__meta">
        <span className="ml-theme-card__name">
          <span className="ml-theme-card__title">{name}</span>
          {selected ? (
            <span className="ml-theme-card__badge">
              <Icon icon={Check} size={12} />
              {t('settings.appearance.themeActive')}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  )
}

function issueText(issue: CustomPaletteIssue, t: (key: string, o?: Record<string, unknown>) => string, isDark: boolean): string {
  const ratio = issue.ratio.toFixed(2)
  return t(`settings.appearance.customIssue_${issue.id}`, {
    ratio,
    min: issue.min,
    mode: t(isDark ? 'settings.appearance.modeDark' : 'settings.appearance.modeLight')
  })
}

/**
 * Custom themes, edited as a draft: color picks, the contrast report and the "Improve contrast"
 * proposal only change the preview until Apply saves them. Saved colors are never adjusted
 * behind the user's back; readable text and indicators are derived on top of them instead.
 */
export function CustomThemeEditor({ isDark }: { isDark: boolean }): React.JSX.Element {
  const { t } = useTranslation()
  const family: ThemeFamily = isDark ? 'dark' : 'light'
  const scheme = useThemeStore((s) => (isDark ? s.darkScheme : s.lightScheme))
  const saved = useThemeStore((s) => (isDark ? s.customPaletteDark : s.customPaletteLight))
  const customThemes = useThemeStore((s) => (isDark ? s.customThemesDark : s.customThemesLight))
  const activeId = useThemeStore((s) => (isDark ? s.activeCustomThemeIdDark : s.activeCustomThemeIdLight))
  const setCustomPalette = useThemeStore((s) => s.setCustomPalette)
  const saveCustomTheme = useThemeStore((s) => s.saveCustomTheme)
  const renameCustomTheme = useThemeStore((s) => s.renameCustomTheme)
  const selectCustomTheme = useThemeStore((s) => s.selectCustomTheme)
  const deleteCustomTheme = useThemeStore((s) => s.deleteCustomTheme)
  const beginCustomDraft = useThemeStore((s) => s.beginCustomDraft)

  const [draft, setDraft] = useState<CustomThemeColors>(saved)
  const [improved, setImproved] = useState(false)
  const activeName = customThemes.find((theme) => theme.id === activeId)?.name ?? ''
  const [name, setName] = useState(activeName)

  // A different saved palette (another custom theme, or the other mode) restarts the draft.
  useEffect(() => {
    setDraft(saved)
    setImproved(false)
  }, [saved])
  useEffect(() => setName(activeName), [activeId, activeName])

  const customSelected = scheme === 'custom'
  const dirty = !samePalette(draft, saved)
  const issues = useMemo(() => analyzeCustomPalette(draft, isDark), [draft, isDark])
  const fixable = issues.some((i) => i.severity === 'fixable')
  const draftTokens = useMemo(() => resolveThemeTokens('custom', isDark, draft), [draft, isDark])
  const derived = useMemo(() => deriveSemanticTokens(draftTokens), [draftTokens])
  const defaults = isDark ? DEFAULT_CUSTOM_DARK : DEFAULT_CUSTOM_LIGHT

  const apply = (): void => {
    setCustomPalette(draft, family)
    setImproved(false)
  }

  return (
    <div className="ml-custom-theme">
      <div className="ml-theme-gallery__grid" role="radiogroup" aria-label={t('settings.appearance.customThemesTitle')}>
        <CustomCard
          name={t('common.custom')}
          palette={customSelected && activeId === null ? draft : saved}
          isDark={isDark}
          selected={customSelected && activeId === null}
          onSelect={() => beginCustomDraft(family)}
        />
        {customThemes.map((theme) => (
          <CustomCard
            key={theme.id}
            name={theme.name}
            palette={{ accent: theme.accentColor, background: theme.background, surface: theme.surface, sidebar: theme.sidebar }}
            isDark={isDark}
            selected={customSelected && activeId === theme.id}
            onSelect={() => selectCustomTheme(theme.id, family)}
          />
        ))}
      </div>

      {customSelected ? (
        <div className="ml-custom-theme__editor">
          <div className="ml-custom-theme__controls">
            <div className="ml-settings-theme-colors">
              {SLOTS.map(([slot, label]) => (
                <label key={slot} className="ml-settings-theme-color">
                  <ColorPicker
                    value={draft[slot]}
                    onChange={(color: AggregationColor) => {
                      setDraft((d) => ({ ...d, [slot]: color.toHexString() }))
                      setImproved(false)
                    }}
                  />
                  <span>{t(label)}</span>
                  <code>{normalizeHex(draft[slot]).toUpperCase()}</code>
                </label>
              ))}
            </div>

            <div className="ml-custom-theme__derived" aria-label={t('settings.appearance.customDerivedTitle')}>
              <span className="ml-custom-theme__derived-title">{t('settings.appearance.customDerivedTitle')}</span>
              {(
                [
                  ['customDerivedText', derivedPair(derived.typography.primary, draft.surface)],
                  ['customDerivedOnAccent', derivedPair(derived.accent.foreground, draft.accent)],
                  ['customDerivedIndicator', derivedPair(derived.accent.indicator, draft.surface)],
                  ['customDerivedSidebarText', derivedPair(draftTokens.sidebarText?.primary ?? derived.typography.primary, draft.sidebar)]
                ] as const
              ).map(([key, pair]) => (
                <span key={key} className="ml-custom-theme__derived-row">
                  <span className="ml-custom-theme__chip" style={{ background: pair.bg, color: pair.fg }}>
                    Aa
                  </span>
                  <span>{t(`settings.appearance.${key}`)}</span>
                  <code>{pair.fg.toUpperCase()}</code>
                </span>
              ))}
            </div>

            <div className={`ml-custom-theme__report${issues.length ? '' : ' is-ok'}`} role="status">
              <span className="ml-custom-theme__report-title">{t('settings.appearance.customContrastTitle')}</span>
              {issues.length === 0 ? (
                <span className="ml-custom-theme__issue is-ok">
                  <Icon icon={Check} size={14} />
                  {t('settings.appearance.customContrastOk')}
                </span>
              ) : (
                issues.map((issue) => (
                  <span key={issue.id} className={`ml-custom-theme__issue is-${issue.severity}`}>
                    <Icon icon={issue.severity === 'fixable' ? AlertTriangle : Info} size={14} />
                    {issueText(issue, t, isDark)}
                  </span>
                ))
              )}
              {improved ? <span className="ml-custom-theme__note">{t('settings.appearance.customImprovedNote')}</span> : null}
            </div>

            <div className="ml-custom-theme__actions">
              <Button
                icon={<Icon icon={Sparkles} size={14} />}
                disabled={!fixable}
                onClick={() => {
                  setDraft(improveCustomPalette(draft, isDark))
                  setImproved(true)
                }}
              >
                {t('settings.appearance.customImprove')}
              </Button>
              <Button
                icon={<Icon icon={RotateCcw} size={14} />}
                disabled={samePalette(draft, defaults)}
                onClick={() => {
                  setDraft(defaults)
                  setImproved(false)
                }}
              >
                {t('settings.appearance.customResetColors')}
              </Button>
              <span className="ml-custom-theme__spacer" />
              {dirty ? <span className="ml-custom-theme__dirty">{t('settings.appearance.customUnsaved')}</span> : null}
              <Button icon={<Icon icon={Undo2} size={14} />} disabled={!dirty} onClick={() => setDraft(saved)}>
                {t('common.cancel')}
              </Button>
              <Button type="primary" icon={<Icon icon={Check} size={14} />} disabled={!dirty} onClick={apply}>
                {t('settings.appearance.customApply')}
              </Button>
            </div>
          </div>

          <div className="ml-custom-theme__preview">
            <span className="ml-custom-theme__preview-label">{t('settings.appearance.customPreview')}</span>
            <ThemePreview tokens={draftTokens} />
          </div>

          <div className="ml-settings-theme-custom">
            <Input
              value={name}
              placeholder={t('settings.appearance.saveCustomThemePlaceholder')}
              onChange={(e) => setName(e.target.value)}
              style={{ flex: 1, minWidth: 140, maxWidth: 240 }}
            />
            {activeId ? (
              <Button icon={<Icon icon={Save} variant="detail" />} disabled={!name.trim()} onClick={() => renameCustomTheme(name, family)}>
                {t('settings.appearance.updateCustomTheme')}
              </Button>
            ) : null}
            <Button
              icon={<Icon icon={Save} variant="detail" />}
              disabled={!name.trim()}
              onClick={() => {
                if (dirty) setCustomPalette(draft, family)
                saveCustomTheme(name, family)
                setName('')
              }}
            >
              {t(activeId ? 'settings.appearance.saveCustomThemeAsNew' : 'settings.appearance.save')}
            </Button>
            {activeId ? (
              <Button
                danger
                icon={<Icon icon={Trash2} variant="detail" />}
                onClick={() => {
                  deleteCustomTheme(activeId, family)
                  setName('')
                }}
              >
                {t('settings.appearance.deleteCustomTheme')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function derivedPair(fg: string, bg: string): { fg: string; bg: string } {
  return { fg, bg: normalizeHex(bg) }
}
