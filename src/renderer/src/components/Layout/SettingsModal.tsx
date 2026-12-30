import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import {
  Button,
  Input,
  Modal,
  Segmented,
  Select,
  Slider,
  Typography,
  message
} from 'antd'
import type { LucideIcon } from 'lucide-react'
import {
  Bell,
  Bot,
  ChevronLeft,
  Code2,
  FolderOpen,
  Gauge,
  Info,
  Keyboard,
  LayoutDashboard,
  Layers2,
  Link,
  Palette,
  Search,
  Settings2,
  Sparkles
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { normalizeUtilityFabSide } from '@shared/types/app'
import { Icon } from '../ui/Icon'
import { DirectionalSwap, TabIndicator } from '../ui/motion/primitives'
import { refreshIntervalOptions, useLiveRefreshStore } from '../../stores/liveRefreshStore'
import { useTablePageSizeStore } from '../../stores/tablePageSizeStore'
import { TABLE_PAGE_SIZE_OPTIONS } from '../../utils/tablePagination'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { useUpdateStore } from '../../stores/updateStore'
import { SettingsAbout } from './SettingsAbout'
import type { AppInfoResponse } from '@shared/types/app'
import { APP_LOCALES, APP_LOCALE_LABELS, type AppLocale } from '@shared/types/locale'
import { useLayoutMode } from '../../hooks/useLayoutMode'
import { applyDedupeResult } from '../../clusterDedupe'
import { NodesDashboardSettings } from '../Nodes/NodesDashboardSettings'
import { MenuBarWidgetSettings } from './MenuBarWidgetSettings'
import { ChromeToolbarSettings } from './ChromeToolbarSettings'
import { ResourceNavOrderSettings } from './ResourceNavOrderSettings'
import { WorkspaceOrderSettings } from './WorkspaceOrderSettings'
import { KeyboardShortcutsSettings } from './KeyboardShortcutsSettings'
import { PortForwardingSettings } from './PortForwardingSettings'
import { AlertsSettings } from './AlertsSettings'
import { SparksSettings } from './SparksSettings'
import { AiAgentSettings } from './AiAgentSettings'
import { SearchSettings } from './SearchSettings'
import { DeveloperSettings } from './DeveloperSettings'
import { AppearanceSettings } from './AppearanceSettings'
import {
  SettingsRow,
  SettingsPaneTabs,
  SettingsSection,
  SettingsToggleRow
} from './SettingsPrimitives'
import { type SettingsSection as SettingsSectionId, useSettingsUiStore } from '../../stores/settingsUiStore'
import { SETTINGS_SEARCH } from './settingsSearchCatalog'
import { buildSettingsIndex, groupSettingsHits, searchSettings, type SettingsSearchHit } from './settingsSearch'
import { en } from '../../i18n/locales/en'

interface SettingsModalProps {
  open: boolean
  onClose: () => void
}

function paneForSettingsKey(key: string): string | null {
  if (key.includes('kubeconfig') || key.includes('dedupe')) return 'clusters'
  if (key.startsWith('settings.language') || key.startsWith('settings.general') || key.includes('sectionHints.general')) {
    return 'app'
  }
  if (
    key.includes('preferencesTitle') ||
    key.includes('checkAutomatically') ||
    key.includes('checkOnStartup') ||
    key.includes('includePrerelease') ||
    key.includes('autoDownload') ||
    key.includes('askBeforeInstall')
  ) {
    return 'preferences'
  }
  if (key.includes('updates') || key.startsWith('settings.about') || key.includes('sections.about')) return 'overview'
  if (key.includes('nodes')) return 'nodes'
  if (key.includes('workspaceOrder') || key.includes('resourceNav')) return 'order'
  if (
    key.includes('sidebar') ||
    key.includes('showFavorites') ||
    key.includes('showWorkspaces') ||
    key.includes('showSidebarLogos') ||
    key.includes('workspaceDock') ||
    key.includes('showClusterNamespace') ||
    key.includes('tabIcons') ||
    key.includes('showClusterLogos') ||
    key.includes('showResourceIcons') ||
    key.includes('chromeToolbar')
  ) {
    return 'sidebar'
  }
  if (key.startsWith('settings.display')) return 'layout'
  if (key.includes('molly')) return 'molly'
  if (key.includes('cliWorkdir') || key.includes('hideAssistant') || key.includes('pulseChrome') || key.includes('optionsTitle')) {
    return 'options'
  }
  if (key.startsWith('settings.aiAgent')) return 'providers'
  if (key.includes('search.types') || (key.includes('typesTitle') && !key.startsWith('settings.alerts'))) return 'sources'
  if (key.startsWith('settings.search') || key.includes('sections.search')) return 'behavior'
  return null
}

type NavGroup = 'app' | 'clusters' | 'tools' | 'system'

interface NavItem {
  key: SettingsSectionId
  icon: LucideIcon
  group: NavGroup
}

/** The groups of the navigation, in the order they are listed. */
const NAV_GROUPS: NavGroup[] = ['app', 'clusters', 'tools', 'system']

/** In the order they are listed: the app itself, working with clusters, the tools beside them, the system. */
const NAV_ITEMS: NavItem[] = [
  { key: 'general', icon: Settings2, group: 'app' },
  { key: 'appearance', icon: Palette, group: 'app' },
  { key: 'display', icon: LayoutDashboard, group: 'app' },
  { key: 'keyboard', icon: Keyboard, group: 'app' },
  { key: 'search', icon: Search, group: 'app' },
  { key: 'alerts', icon: Bell, group: 'clusters' },
  { key: 'portForwarding', icon: Link, group: 'clusters' },
  { key: 'widget', icon: Gauge, group: 'clusters' },
  { key: 'aiAgent', icon: Bot, group: 'tools' },
  { key: 'sparks', icon: Sparkles, group: 'tools' },
  { key: 'developer', icon: Code2, group: 'system' },
  { key: 'about', icon: Info, group: 'system' }
]

const NAV_ICON = Object.fromEntries(NAV_ITEMS.map((item) => [item.key, item.icon])) as Record<string, LucideIcon>
const NAV_ORDER = NAV_ITEMS.map((item) => item.key)
/** English holds every key; the text searched is the current language's. */
const SETTINGS_INDEX = buildSettingsIndex(en.settings, SETTINGS_SEARCH)

export function SettingsModal({ open, onClose }: SettingsModalProps): React.JSX.Element {
  const { t } = useTranslation()
  const layoutMode = useLayoutMode()
  const isMobileSettings = layoutMode === 'mobile'
  const section = useSettingsUiStore((s) => s.section)
  const setSection = useSettingsUiStore((s) => s.setSection)
  const interval = useLiveRefreshStore((s) => s.interval)
  const setInterval_ = useLiveRefreshStore((s) => s.setInterval)
  const tablePageSize = useTablePageSizeStore((s) => s.pageSize)
  const setTablePageSize = useTablePageSizeStore((s) => s.setPageSize)
  const [appInfo, setAppInfo] = useState<AppInfoResponse | null>(null)

  const updateSettings = useUpdateStore((s) => s.settings)
  const saveUpdateSettings = useUpdateStore((s) => s.saveSettings)
  const showClusterTabLogos = useDisplaySettingsStore((s) => s.showClusterTabLogos)
  const showResourceTabIcons = useDisplaySettingsStore((s) => s.showResourceTabIcons)
  const showFavoritesSection = useDisplaySettingsStore((s) => s.showFavoritesSection)
  const showWorkspacesSection = useDisplaySettingsStore((s) => s.showWorkspacesSection)
  const showSidebarLogos = useDisplaySettingsStore((s) => s.showSidebarLogos)
  const showClusterNamespace = useDisplaySettingsStore((s) => s.showClusterNamespace)
  const resourceDetailPlacement = useDisplaySettingsStore((s) => s.resourceDetailPlacement)
  const resourceDetailMaskBlur = useDisplaySettingsStore((s) => s.resourceDetailMaskBlur)
  const utilityPanelPlacement = useDisplaySettingsStore((s) => s.utilityPanelPlacement)
  const utilityFabSide = useDisplaySettingsStore((s) => s.utilityFabSide)
  const showUtilityFab = useDisplaySettingsStore((s) => s.showUtilityFab)
  const locale = useDisplaySettingsStore((s) => s.locale)
  const kubeconfigScanPath = useDisplaySettingsStore((s) => s.kubeconfigScanPath)
  const setShowClusterTabLogos = useDisplaySettingsStore((s) => s.setShowClusterTabLogos)
  const setShowResourceTabIcons = useDisplaySettingsStore((s) => s.setShowResourceTabIcons)
  const workspaceEnabled = useWorkspaceStore((s) => s.enabled)
  const setWorkspaceEnabled = useWorkspaceStore((s) => s.setEnabled)
  const setShowFavoritesSection = useDisplaySettingsStore((s) => s.setShowFavoritesSection)
  const setShowWorkspacesSection = useDisplaySettingsStore((s) => s.setShowWorkspacesSection)
  const setShowSidebarLogos = useDisplaySettingsStore((s) => s.setShowSidebarLogos)
  const workspaceDockMagnification = useDisplaySettingsStore((s) => s.workspaceDockMagnification)
  const setWorkspaceDockMagnification = useDisplaySettingsStore((s) => s.setWorkspaceDockMagnification)
  const sidebarHubGlow = useDisplaySettingsStore((s) => s.sidebarHubGlow)
  const setSidebarHubGlow = useDisplaySettingsStore((s) => s.setSidebarHubGlow)
  const setShowClusterNamespace = useDisplaySettingsStore((s) => s.setShowClusterNamespace)
  const navIconBrightness = useDisplaySettingsStore((s) => s.navIconBrightness)
  const setNavIconBrightness = useDisplaySettingsStore((s) => s.setNavIconBrightness)
  const setResourceDetailPlacement = useDisplaySettingsStore((s) => s.setResourceDetailPlacement)
  const setResourceDetailMaskBlur = useDisplaySettingsStore((s) => s.setResourceDetailMaskBlur)
  const setUtilityPanelPlacement = useDisplaySettingsStore((s) => s.setUtilityPanelPlacement)
  const setUtilityFabSide = useDisplaySettingsStore((s) => s.setUtilityFabSide)
  const setShowUtilityFab = useDisplaySettingsStore((s) => s.setShowUtilityFab)
  const setLocale = useDisplaySettingsStore((s) => s.setLocale)
  const setKubeconfigScanPath = useDisplaySettingsStore((s) => s.setKubeconfigScanPath)
  const [kubePathDraft, setKubePathDraft] = useState(kubeconfigScanPath)
  const [deduping, setDeduping] = useState(false)
  const [settingsQuery, setSettingsQuery] = useState('')
  const [settingsJump, setSettingsJump] = useState<string | null>(null)
  const [paneBySection, setPaneBySection] = useState<Partial<Record<SettingsSectionId, string>>>({})
  const requestedPane = useSettingsUiStore((s) => s.pane)
  const clearRequestedPane = useSettingsUiStore((s) => s.clearPane)
  useEffect(() => {
    if (!requestedPane) return
    setPaneBySection((current) => ({ ...current, [section]: requestedPane }))
    clearRequestedPane()
  }, [requestedPane, section, clearRequestedPane])

  useEffect(() => {
    if (open) setKubePathDraft(kubeconfigScanPath)
  }, [open, kubeconfigScanPath])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void window.api.app.getInfo().then((info) => {
      if (!cancelled) setAppInfo(info)
    })
    return () => {
      cancelled = true
    }
  }, [open])

  function handleDedupeClusters(): void {
    Modal.confirm({
      title: t('settings.general.dedupeConfirmTitle'),
      content: t('settings.general.dedupeConfirmBody'),
      okText: t('settings.general.dedupeConfirmOk'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        setDeduping(true)
        try {
          const result = await window.api.clusterStore.dedupe()
          applyDedupeResult(result)
          if (result.groupsMerged === 0) {
            message.info(t('settings.general.dedupeNone'))
          } else {
            message.success(
              t('settings.general.dedupeDone', {
                groups: result.groupsMerged,
                removed: result.removedIds.length,
                kept: result.kept
              })
            )
          }
        } catch (err) {
          message.error(err instanceof Error ? err.message : String(err))
        } finally {
          setDeduping(false)
        }
      }
    })
  }

  const intervalOptions = useMemo(
    () =>
      refreshIntervalOptions.map((opt) => ({
        ...opt,
        label: opt.value === 'manual' ? t('common.manual') : opt.label
      })),
    [t]
  )

  const languageOptions = useMemo(
    () => APP_LOCALES.map((code) => ({ value: code, label: APP_LOCALE_LABELS[code] })),
    []
  )

  const settingsHits = useMemo(() => searchSettings(SETTINGS_INDEX, settingsQuery, t), [settingsQuery, t])
  const settingsHitGroups = useMemo(() => groupSettingsHits(settingsHits, NAV_ORDER), [settingsHits])

  function openSettingsHit(hit: SettingsSearchHit): void {
    const pane = paneForSettingsKey(hit.key)
    if (pane) setPaneBySection((current) => ({ ...current, [hit.section]: pane }))
    setSection(hit.section)
    setSettingsJump(hit.title)
  }

  useEffect(() => {
    if (!settingsJump) return
    const needle = settingsJump.toLowerCase()
    const root = document.querySelector('.ml-settings-main')
    const nodes = root?.querySelectorAll<HTMLElement>('.ml-settings-section__title, .ml-settings-row__title')
    if (nodes) {
      for (const node of nodes) {
        if ((node.textContent || '').toLowerCase().includes(needle)) {
          node.closest('section, .ml-settings-row')?.scrollIntoView({ block: 'start' })
          break
        }
      }
    }
    setSettingsJump(null)
  }, [settingsJump, section])

  // Direction of the section change, in nav order, so the content slides the way the
  // highlight moved. The ref holds the previous section; it is updated after paint.
  const previousSectionRef = useRef(section)
  const sectionDirection: 1 | -1 =
    NAV_ITEMS.findIndex((i) => i.key === section) >=
    NAV_ITEMS.findIndex((i) => i.key === previousSectionRef.current)
      ? 1
      : -1
  useEffect(() => {
    previousSectionRef.current = section
  }, [section])

  function renderNavGroup(items: NavItem[], label: string): React.JSX.Element {
    return (
      <div className="ml-settings-nav__group">
        {!isMobileSettings ? <div className="ml-settings-nav__group-label">{label}</div> : null}
        <div className="ml-settings-nav__list" role="tablist" aria-orientation={isMobileSettings ? 'horizontal' : 'vertical'}>
          {items.map((item) => {
            const active = section === item.key
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`ml-settings-nav__item${active ? ' is-active' : ''}`}
                onClick={() => setSection(item.key)}
              >
                {active ? <TabIndicator variant="fill" /> : null}
                <Icon icon={item.icon} variant="action" />
                <span>{t(`settings.sections.${item.key}`)}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  function renderSection(): React.ReactNode {
    switch (section) {
      case 'general':
        return (
          <>
            <SettingsPaneTabs
              value={paneBySection.general ?? 'app'}
              onChange={(pane) => setPaneBySection((current) => ({ ...current, general: pane }))}
              options={[
                { value: 'app', label: t('settings.panes.app') },
                { value: 'clusters', label: t('settings.panes.clusters') }
              ]}
            />
            {(paneBySection.general ?? 'app') === 'clusters' ? null : (
            <>
            <SettingsSection title={t('settings.language.title')} description={t('settings.language.hint')}>
              <div className="ml-settings-segmented-wrap">
                <Select
                  value={locale}
                  onChange={(value: AppLocale) => void setLocale(value)}
                  options={languageOptions}
                  style={{ width: 260, maxWidth: '100%' }}
                />
              </div>
            </SettingsSection>

            <SettingsSection
              title={t('settings.general.refreshTitle')}
              description={t('settings.general.refreshHint')}
            >
              <div className="ml-settings-segmented-wrap">
                <Select
                  value={interval}
                  onChange={setInterval_}
                  options={intervalOptions}
                  style={{ width: 220, maxWidth: '100%' }}
                />
              </div>
            </SettingsSection>

            <SettingsSection
              title={t('settings.general.pageSizeTitle')}
              description={t('settings.general.pageSizeHint')}
            >
              <div className="ml-settings-segmented-wrap">
                <Select
                  value={tablePageSize}
                  onChange={setTablePageSize}
                  options={TABLE_PAGE_SIZE_OPTIONS.map((size) => ({ value: Number(size), label: size }))}
                  style={{ width: 140, maxWidth: '100%' }}
                />
              </div>
            </SettingsSection>
            </>
            )}
            {(paneBySection.general ?? 'app') === 'clusters' ? (
            <>
            <SettingsSection
              title={t('settings.general.kubeconfigPathTitle')}
              description={t('settings.general.kubeconfigPathHint')}
            >
              <div className="ml-settings-path-row">
                <Input
                  value={kubePathDraft}
                  placeholder={t('settings.general.kubeconfigPathPlaceholder')}
                  onChange={(e) => setKubePathDraft(e.target.value)}
                  onBlur={() => {
                    if (kubePathDraft !== kubeconfigScanPath) void setKubeconfigScanPath(kubePathDraft)
                  }}
                  className="ml-settings-path-row__input"
                />
                <Button
                  icon={<Icon icon={FolderOpen} variant="detail" />}
                  onClick={() => {
                    void window.api.kubeconfig.pickFile().then((r) => {
                      if (!r.canceled && r.filePath) {
                        setKubePathDraft(r.filePath)
                        void setKubeconfigScanPath(r.filePath)
                      }
                    })
                  }}
                >
                  {t('settings.general.kubeconfigPickFile')}
                </Button>
                <Button
                  onClick={() => {
                    void window.api.kubeconfig.pickDirectory().then((r) => {
                      if (!r.canceled && r.directoryPath) {
                        setKubePathDraft(r.directoryPath)
                        void setKubeconfigScanPath(r.directoryPath)
                      }
                    })
                  }}
                >
                  {t('settings.general.kubeconfigPickFolder')}
                </Button>
                <Button
                  type="text"
                  onClick={() => {
                    setKubePathDraft('')
                    void setKubeconfigScanPath('')
                  }}
                >
                  {t('settings.general.kubeconfigReset')}
                </Button>
              </div>
            </SettingsSection>

            <SettingsSection
              title={t('settings.general.dedupeTitle')}
              description={t('settings.general.dedupeHint')}
              actions={
                <Button
                  icon={<Icon icon={Layers2} variant="detail" />}
                  loading={deduping}
                  onClick={handleDedupeClusters}
                >
                  {t('settings.general.dedupe')}
                </Button>
              }
            >
              <Typography.Text type="secondary" className="ml-settings-inline-hint">
                {t('settings.general.dedupeConfirmBody')}
              </Typography.Text>
            </SettingsSection>
            </>
            ) : null}
          </>
        )

      case 'alerts':
        return <AlertsSettings />

      // About and updates share one page: the overview (app + update status) and the update preferences.
      case 'updates':
      case 'about': {
        const aboutPane = paneBySection.about === 'preferences' ? 'preferences' : 'overview'
        return (
          <>
            <SettingsPaneTabs
              value={aboutPane}
              onChange={(pane) => setPaneBySection((current) => ({ ...current, about: pane }))}
              options={[
                { value: 'overview', label: t('settings.panes.overview') },
                { value: 'preferences', label: t('settings.panes.updatePreferences') }
              ]}
            />
            {aboutPane === 'overview' ? <SettingsAbout appInfo={appInfo} /> : null}
            {aboutPane === 'preferences' ? (
            <SettingsSection
              title={t('settings.updates.preferencesTitle')}
              description={t('settings.updates.preferencesHint')}
            >
              <SettingsToggleRow
                title={t('settings.updates.checkAutomatically')}
                checked={updateSettings?.checkAutomatically ?? true}
                onChange={(checked) => void saveUpdateSettings({ checkAutomatically: checked })}
              />
              <SettingsToggleRow
                title={t('settings.updates.checkOnStartup')}
                checked={updateSettings?.checkOnStartup ?? true}
                onChange={(checked) => void saveUpdateSettings({ checkOnStartup: checked })}
              />
              <SettingsToggleRow
                title={t('settings.updates.includePrerelease')}
                checked={updateSettings?.includePrerelease ?? false}
                onChange={(checked) => void saveUpdateSettings({ includePrerelease: checked })}
              />
              <SettingsToggleRow
                title={t('settings.updates.autoDownload')}
                checked={updateSettings?.autoDownload ?? true}
                onChange={(checked) => void saveUpdateSettings({ autoDownload: checked })}
              />
              <SettingsToggleRow
                title={t('settings.updates.askBeforeInstall')}
                checked={updateSettings?.askBeforeInstall ?? true}
                onChange={(checked) => void saveUpdateSettings({ askBeforeInstall: checked })}
              />
            </SettingsSection>
            ) : null}
          </>
        )
      }

      case 'display': {
        const displayPane = paneBySection.display ?? 'layout'
        return (
          <>
            <SettingsPaneTabs
              value={displayPane}
              onChange={(pane) => setPaneBySection((current) => ({ ...current, display: pane }))}
              options={[
                { value: 'layout', label: t('settings.panes.layout') },
                { value: 'sidebar', label: t('settings.panes.sidebar') },
                { value: 'order', label: t('settings.panes.order') },
                { value: 'nodes', label: t('settings.panes.nodes') }
              ]}
            />
            {displayPane === 'layout' ? (
            <>
            <SettingsSection
              title={t('settings.display.detailsTitle')}
              description={t('settings.display.detailsHint')}
            >
              <div className="ml-settings-segmented-wrap">
                <Segmented
                  block
                  value={resourceDetailPlacement}
                  onChange={(value) => void setResourceDetailPlacement(value as typeof resourceDetailPlacement)}
                  options={[
                    { value: 'drawer', label: t('settings.display.placementDrawer') },
                    { value: 'right', label: t('settings.display.placementRight') },
                    { value: 'bottom', label: t('settings.display.placementBottom') }
                  ]}
                />
              </div>
              <SettingsToggleRow
                title={t('settings.display.detailMaskBlur')}
                description={t('settings.display.detailMaskBlurHint')}
                checked={resourceDetailMaskBlur}
                onChange={(checked) => void setResourceDetailMaskBlur(checked)}
              />
            </SettingsSection>

            <SettingsSection
              title={t('settings.display.panelTitle')}
              description={t('settings.display.panelHint')}
            >
              <div className="ml-settings-segmented-wrap">
                <Segmented
                  block
                  value={utilityPanelPlacement}
                  onChange={(value) => void setUtilityPanelPlacement(value as typeof utilityPanelPlacement)}
                  options={[
                    { value: 'bottom', label: t('settings.display.panelPlacementBottom') },
                    { value: 'right', label: t('settings.display.panelPlacementRight') },
                    { value: 'left', label: t('settings.display.panelPlacementLeft') }
                  ]}
                />
              </div>
            </SettingsSection>

            <SettingsSection
              title={t('settings.display.fabTitle')}
              description={t('settings.display.fabHint')}
            >
              <SettingsToggleRow
                title={t('settings.display.showUtilityFab')}
                description={t('settings.display.showUtilityFabHint')}
                checked={showUtilityFab}
                onChange={(checked) => void setShowUtilityFab(checked)}
              />
              <div className="ml-fab-dock-picker" role="radiogroup" aria-label={t('settings.display.fabDockLabel')}>
                {(
                  [
                    ['left-middle', 'fabSideLeftMiddle'],
                    ['right-middle', 'fabSideRightMiddle'],
                    ['left-bottom', 'fabSideLeftBottom'],
                    ['right-bottom', 'fabSideRightBottom']
                  ] as const
                ).map(([value, labelKey]) => {
                  const selected = normalizeUtilityFabSide(utilityFabSide) === value
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={!showUtilityFab}
                      className={`ml-fab-dock-picker__cell${selected ? ' is-selected' : ''}`}
                      data-dock={value}
                      onClick={() => void setUtilityFabSide(value)}
                    >
                      <span className="ml-fab-dock-picker__frame" aria-hidden>
                        <span className="ml-fab-dock-picker__dot" />
                      </span>
                      <span className="ml-fab-dock-picker__label">{t(`settings.display.${labelKey}`)}</span>
                    </button>
                  )
                })}
              </div>
            </SettingsSection>
            </>
            ) : null}
            {displayPane === 'sidebar' ? (
            <>
            <SettingsSection
              title={t('settings.display.sidebarTitle')}
              description={t('settings.display.showFavoritesHint')}
            >
              <SettingsToggleRow
                title={t('settings.display.showFavorites')}
                description={t('settings.display.showFavoritesHint')}
                checked={showFavoritesSection}
                onChange={(checked) => void setShowFavoritesSection(checked)}
              />
              <SettingsToggleRow
                title={t('settings.display.showWorkspaces')}
                description={t('settings.display.showWorkspacesHint')}
                checked={showWorkspacesSection}
                onChange={(checked) => void setShowWorkspacesSection(checked)}
              />
              <SettingsToggleRow
                title={t('settings.display.showSidebarLogos')}
                description={t('settings.display.showSidebarLogosHint')}
                checked={showSidebarLogos}
                onChange={(checked) => void setShowSidebarLogos(checked)}
              />
              <SettingsToggleRow
                title={t('settings.display.workspaceDockMagnification')}
                description={t('settings.display.workspaceDockMagnificationHint')}
                checked={workspaceDockMagnification}
                onChange={(checked) => void setWorkspaceDockMagnification(checked)}
              />
              <SettingsToggleRow
                title={t('settings.display.sidebarHubGlow')}
                description={t('settings.display.sidebarHubGlowHint')}
                checked={sidebarHubGlow}
                onChange={(checked) => void setSidebarHubGlow(checked)}
              />
              <SettingsToggleRow
                title={t('settings.display.showClusterNamespace')}
                description={t('settings.display.showClusterNamespaceHint')}
                checked={showClusterNamespace}
                onChange={(checked) => void setShowClusterNamespace(checked)}
              />
              <SettingsRow
                title={t('settings.display.navIconBrightness')}
                description={t('settings.display.navIconBrightnessHint', { value: navIconBrightness })}
                stacked
                control={
                  <Slider
                    min={40}
                    max={100}
                    step={5}
                    value={navIconBrightness}
                    onChange={(value: number) => void setNavIconBrightness(value)}
                    tooltip={{ formatter: (value) => `${value ?? navIconBrightness}%` }}
                  />
                }
              />
            </SettingsSection>

            <SettingsSection
              title={t('settings.display.tabIconsTitle')}
              description={t('settings.display.tabIconsHint')}
            >
              <SettingsToggleRow
                title={t('settings.display.showClusterLogos')}
                checked={showClusterTabLogos}
                onChange={(checked) => void setShowClusterTabLogos(checked)}
              />
              <SettingsToggleRow
                title={t('settings.display.showResourceIcons')}
                checked={showResourceTabIcons}
                onChange={(checked) => void setShowResourceTabIcons(checked)}
              />
              <SettingsToggleRow
                title={t('workspace.settingTitle')}
                description={t('workspace.settingHint')}
                checked={workspaceEnabled}
                onChange={(checked) => setWorkspaceEnabled(checked)}
              />
            </SettingsSection>

            <SettingsSection
              title={t('settings.display.chromeToolbarTitle')}
              description={t('settings.display.chromeToolbarHint')}
            >
              <ChromeToolbarSettings />
            </SettingsSection>
            </>
            ) : null}
            {displayPane === 'order' ? (
            <>
            <SettingsSection
              title={t('settings.display.workspaceOrderTitle')}
              description={t('settings.display.workspaceOrderHint')}
            >
              <WorkspaceOrderSettings />
            </SettingsSection>
            <SettingsSection
              title={t('settings.display.resourceNavOrderTitle')}
              description={t('settings.display.resourceNavOrderHint')}
            >
              <ResourceNavOrderSettings />
            </SettingsSection>
            </>
            ) : null}
            {displayPane === 'nodes' ? (
            <SettingsSection
              title={t('settings.display.nodesTitle')}
              description={t('settings.display.nodesHint')}
            >
              <NodesDashboardSettings />
            </SettingsSection>
            ) : null}
          </>
        )
      }

      case 'widget':
        return <MenuBarWidgetSettings />

      case 'keyboard':
        return <KeyboardShortcutsSettings />

      case 'search':
        return (
          <SearchSettings
            pane={paneBySection.search ?? 'behavior'}
            onPaneChange={(pane) => setPaneBySection((current) => ({ ...current, search: pane }))}
          />
        )

      case 'appearance':
        return (
          <AppearanceSettings />
        )

      case 'sparks':
        return <SparksSettings />

      case 'aiAgent':
        return (
          <AiAgentSettings
            pane={paneBySection.aiAgent ?? 'molly'}
            onPaneChange={(pane) => setPaneBySection((current) => ({ ...current, aiAgent: pane }))}
          />
        )


      case 'portForwarding':
        return <PortForwardingSettings />

      case 'developer':
        return <DeveloperSettings />

    }
  }

  return (
    <Modal
      title={null}
      open={open}
      onCancel={onClose}
      footer={null}
      closable={false}
      width="100vw"
      transitionName="ant-fade"
      maskTransitionName="ant-fade"
      destroyOnHidden
      className="ml-settings-modal"
      rootClassName="ml-settings-modal-root"
      styles={{
        container: {
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        },
        body: {
          flex: 1,
          minHeight: 0,
          height: '100%',
          padding: 0,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column'
        }
      }}
    >
      <div className={`ml-settings${isMobileSettings ? ' ml-settings--mobile' : ''}`}>
        <header className="ml-settings-bar">
          <button type="button" className="ml-settings-bar__back" aria-label={t('common.close')} onClick={onClose}>
            <Icon icon={ChevronLeft} variant="action" />
          </button>
          <span className="ml-settings-bar__title">{t('settings.title')}</span>
        </header>
        <aside className="ml-settings-nav" aria-label={t('settings.title')}>
          <div className="ml-settings-nav__search">
            <Input
              allowClear
              prefix={<Icon icon={Search} variant="micro" />}
              value={settingsQuery}
              placeholder={t('settings.searchPlaceholder')}
              onChange={(e) => setSettingsQuery(e.target.value)}
              onPressEnter={() => {
                const first = settingsHitGroups[0]?.hits[0]
                if (first) openSettingsHit(first)
              }}
            />
          </div>
          <div className="ml-settings-nav__scroll">
          {settingsQuery.trim() ? (
            <div className="ml-settings-nav__results" aria-label={t('settings.searchPlaceholder')}>
              {settingsHitGroups.length === 0 ? (
                <p className="ml-settings-nav__empty">{t('settings.searchEmpty')}</p>
              ) : (
                settingsHitGroups.map((group) => (
                  <section key={group.section} className="ml-settings-nav__result-group">
                    <h3 className="ml-settings-nav__result-heading">
                      <Icon icon={NAV_ICON[group.section]} variant="micro" />
                      <span>{t(`settings.sections.${group.section}`)}</span>
                      <span className="ml-settings-nav__result-count">{group.hits.length}</span>
                    </h3>
                    {group.hits.map((hit) => (
                      <button
                        key={hit.key}
                        type="button"
                        className="ml-settings-nav__result"
                        onClick={() => openSettingsHit(hit)}
                      >
                        <span className="ml-settings-nav__result-label">{hit.title}</span>
                        {hit.hint ? <span className="ml-settings-nav__result-hint">{hit.hint}</span> : null}
                      </button>
                    ))}
                  </section>
                ))
              )}
            </div>
          ) : (
            <>
              {NAV_GROUPS.map((group) => (
                <Fragment key={group}>
                  {renderNavGroup(
                    NAV_ITEMS.filter((item) => item.group === group),
                    t(`settings.navGroups.${group}`)
                  )}
                </Fragment>
              ))}
            </>
          )}
          </div>
        </aside>

        <div className="ml-settings-main">
          <header className="ml-settings-main__header">
            <Typography.Title level={4} className="ml-settings-main__title">
              {t(`settings.sections.${section}`)}
            </Typography.Title>
            <Typography.Text type="secondary" className="ml-settings-main__subtitle">
              {t(`settings.sectionHints.${section}`)}
            </Typography.Text>
          </header>
          <div className="ml-settings-main__body">
            <DirectionalSwap swapKey={section} direction={sectionDirection}>
              {renderSection()}
            </DirectionalSwap>
          </div>
        </div>
      </div>
    </Modal>
  )
}
