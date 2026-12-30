import { create } from 'zustand'
import {
  defaultDisplaySettings,
  type DisplaySettings,
  type ResourceDetailPlacement,
  type UtilityFabOffset,
  type UtilityFabSide,
  type UtilityPanelPlacement,
  normalizeUtilityFabSide,
  normalizeUiTypography,
  normalizeNavIconBrightness,
  type UiTypographyPrefs
} from '@shared/types/app'
import { applyUiTypography } from '../theme/applyUiTypography'
import {
  normalizeKeyboardShortcuts,
  type KeyboardShortcuts,
  type ShortcutActionId,
  type ShortcutBinding,
  bindingsEqual
} from '@shared/types/keyboardShortcuts'
import { normalizeAppLocale, type AppLocale } from '@shared/types/locale'
import {
  normalizeNodesDashboardPrefs,
  NODES_DASHBOARD_SPAN_LIMITS,
  NODES_DASHBOARD_SPANS,
  type NodesDashboardPrefs,
  type NodesDashboardSectionId
} from '@shared/types/nodesDashboard'
import {
  normalizeChromeToolbarPrefs,
  type ChromeToolbarActionId,
  type ChromeToolbarPrefs
} from '@shared/types/chromeToolbar'
import {
  normalizeResourceNavOrder,
  type ResourceNavItemId
} from '@shared/types/resourceNavOrder'
import {
  normalizeMenuBarWidgetPrefs,
  type MenuBarWidgetPrefs
} from '@shared/types/menuBarWidget'
import { normalizeWindowGlassPrefs, type WindowGlassPrefs } from '@shared/types/windowGlass'
import { applyWindowGlassToDocument } from '../theme/windowGlass'
import i18n from '../i18n'
import { applyDayjsLocale } from '../i18n/antdLocales'

interface DisplaySettingsState extends DisplaySettings {
  hydrated: boolean
  hydrate: () => Promise<void>
  setShowClusterTabLogos: (value: boolean) => Promise<void>
  setShowResourceTabIcons: (value: boolean) => Promise<void>
  setShowFavoritesSection: (value: boolean) => Promise<void>
  setShowWorkspacesSection: (value: boolean) => Promise<void>
  setShowSidebarLogos: (value: boolean) => Promise<void>
  setWorkspaceDockMagnification: (value: boolean) => Promise<void>
  setSidebarHubGlow: (value: boolean) => Promise<void>
  setShowClusterNamespace: (value: boolean) => Promise<void>
  setNavIconBrightness: (value: number) => Promise<void>
  setUiTypography: (value: Partial<UiTypographyPrefs>) => Promise<void>
  setResourceDetailPlacement: (value: ResourceDetailPlacement) => Promise<void>
  setResourceDetailMaskBlur: (value: boolean) => Promise<void>
  setUtilityPanelPlacement: (value: UtilityPanelPlacement) => Promise<void>
  setUtilityFabSide: (value: UtilityFabSide) => Promise<void>
  setUtilityFabOffset: (value: UtilityFabOffset | null) => Promise<void>
  setShowUtilityFab: (value: boolean) => Promise<void>
  setShowNodesPageEvents: (value: boolean) => Promise<void>
  setNodesDashboardPrefs: (prefs: NodesDashboardPrefs) => Promise<void>
  toggleNodesDashboardSection: (id: NodesDashboardSectionId) => Promise<void>
  reorderNodesDashboardSections: (fromId: NodesDashboardSectionId, toId: NodesDashboardSectionId) => Promise<void>
  cycleNodesDashboardSectionWidth: (id: NodesDashboardSectionId) => Promise<void>
  setMenuBarWidgetPrefs: (patch: Partial<MenuBarWidgetPrefs>) => Promise<void>
  setChromeToolbarPrefs: (prefs: ChromeToolbarPrefs) => Promise<void>
  toggleChromeToolbarAction: (id: ChromeToolbarActionId) => Promise<void>
  reorderChromeToolbarActions: (fromId: ChromeToolbarActionId, toId: ChromeToolbarActionId) => Promise<void>
  setResourceNavOrder: (order: ResourceNavItemId[]) => Promise<void>
  reorderResourceNavItem: (fromId: ResourceNavItemId, toId: ResourceNavItemId) => Promise<void>
  resetResourceNavOrder: () => Promise<void>
  setShortcut: (action: ShortcutActionId, binding: ShortcutBinding) => Promise<void>
  resetShortcuts: () => Promise<void>
  setLocale: (locale: AppLocale) => Promise<void>
  setKubeconfigScanPath: (path: string) => Promise<void>
  setWindowGlass: (patch: Partial<WindowGlassPrefs>) => Promise<void>
}

function applyDisplay(next: DisplaySettings): DisplaySettings {
  const applied = {
    ...defaultDisplaySettings,
    ...next,
    utilityFabSide: normalizeUtilityFabSide(next.utilityFabSide),
    uiTypography: normalizeUiTypography(next.uiTypography),
    nodesDashboard: normalizeNodesDashboardPrefs(next.nodesDashboard),
    menuBarWidget: normalizeMenuBarWidgetPrefs(next.menuBarWidget),
    chromeToolbar: normalizeChromeToolbarPrefs(next.chromeToolbar),
    resourceNavOrder: normalizeResourceNavOrder(next.resourceNavOrder),
    keyboardShortcuts: normalizeKeyboardShortcuts(next.keyboardShortcuts),
    locale: normalizeAppLocale(next.locale),
    windowGlass: normalizeWindowGlassPrefs(next.windowGlass)
  }
  applyUiTypography(applied.uiTypography)
  applyWindowGlassToDocument(applied.windowGlass)
  const brightness = normalizeNavIconBrightness(applied.navIconBrightness)
  applied.navIconBrightness = brightness
  document.documentElement.style.setProperty('--ml-nav-icon-opacity', String(brightness / 100))
  return applied
}

async function syncLocale(locale: AppLocale): Promise<void> {
  applyDayjsLocale(locale)
  if (i18n.language !== locale) {
    await i18n.changeLanguage(locale)
  }
}

export const useDisplaySettingsStore = create<DisplaySettingsState>()((set, get) => ({
  ...defaultDisplaySettings,
  hydrated: false,
  hydrate: async () => {
    const settings = await window.api.app.getDisplaySettings()
    const applied = applyDisplay(settings)
    set({ ...applied, hydrated: true })
    await syncLocale(applied.locale)
  },
  setShowClusterTabLogos: async (value) => {
    const next = await window.api.app.setDisplaySettings({ showClusterTabLogos: value })
    set(applyDisplay(next))
  },
  setShowResourceTabIcons: async (value) => {
    const next = await window.api.app.setDisplaySettings({ showResourceTabIcons: value })
    set(applyDisplay(next))
  },
  setShowFavoritesSection: async (value) => {
    const next = await window.api.app.setDisplaySettings({ showFavoritesSection: value })
    set(applyDisplay(next))
  },
  setShowWorkspacesSection: async (value) => {
    const next = await window.api.app.setDisplaySettings({ showWorkspacesSection: value })
    set(applyDisplay(next))
  },
  setShowSidebarLogos: async (value) => {
    const next = await window.api.app.setDisplaySettings({ showSidebarLogos: value })
    set(applyDisplay(next))
  },
  setWorkspaceDockMagnification: async (value) => {
    const next = await window.api.app.setDisplaySettings({ workspaceDockMagnification: value })
    set(applyDisplay(next))
  },
  setSidebarHubGlow: async (value) => {
    const next = await window.api.app.setDisplaySettings({ sidebarHubGlow: value })
    set(applyDisplay(next))
  },
  setShowClusterNamespace: async (value) => {
    const next = await window.api.app.setDisplaySettings({ showClusterNamespace: value })
    set(applyDisplay(next))
  },
  setNavIconBrightness: async (value) => {
    const next = await window.api.app.setDisplaySettings({
      navIconBrightness: normalizeNavIconBrightness(value)
    })
    set(applyDisplay(next))
  },
  setUiTypography: async (value) => {
    const current = normalizeUiTypography(get().uiTypography)
    const next = await window.api.app.setDisplaySettings({
      uiTypography: normalizeUiTypography({ ...current, ...value })
    })
    set(applyDisplay(next))
  },
  setResourceDetailPlacement: async (value) => {
    const next = await window.api.app.setDisplaySettings({ resourceDetailPlacement: value })
    set(applyDisplay(next))
  },
  setResourceDetailMaskBlur: async (value) => {
    const next = await window.api.app.setDisplaySettings({ resourceDetailMaskBlur: value })
    set(applyDisplay(next))
  },
  setUtilityPanelPlacement: async (value) => {
    const next = await window.api.app.setDisplaySettings({ utilityPanelPlacement: value })
    set(applyDisplay(next))
  },
  setUtilityFabSide: async (value) => {
    const next = await window.api.app.setDisplaySettings({
      utilityFabSide: value,
      utilityFabOffset: null
    })
    set(applyDisplay(next))
  },
  setUtilityFabOffset: async (value) => {
    const next = await window.api.app.setDisplaySettings({ utilityFabOffset: value })
    set(applyDisplay(next))
  },
  setShowUtilityFab: async (value) => {
    const next = await window.api.app.setDisplaySettings({ showUtilityFab: value })
    set(applyDisplay(next))
  },
  setShowNodesPageEvents: async (value) => {
    const next = await window.api.app.setDisplaySettings({ showNodesPageEvents: value })
    set(applyDisplay(next))
  },
  setNodesDashboardPrefs: async (prefs) => {
    const normalized = normalizeNodesDashboardPrefs(prefs)
    // Show the new layout at once: a dropped widget must not jump back while the save runs.
    set({ nodesDashboard: normalized })
    const next = await window.api.app.setDisplaySettings({ nodesDashboard: normalized })
    set(applyDisplay(next))
  },
  toggleNodesDashboardSection: async (id) => {
    const current = normalizeNodesDashboardPrefs(get().nodesDashboard)
    const visible = { ...current.visible, [id]: !current.visible[id] }
    await get().setNodesDashboardPrefs({ ...current, visible })
  },
  cycleNodesDashboardSectionWidth: async (id) => {
    const current = normalizeNodesDashboardPrefs(get().nodesDashboard)
    const { min, max } = NODES_DASHBOARD_SPAN_LIMITS[id]
    const steps = NODES_DASHBOARD_SPANS.filter((s) => s >= min && s <= max)
    const next = steps[(steps.indexOf(current.span[id]) + 1) % steps.length] ?? max
    await get().setNodesDashboardPrefs({ ...current, span: { ...current.span, [id]: next } })
  },
  reorderNodesDashboardSections: async (fromId, toId) => {
    const current = normalizeNodesDashboardPrefs(get().nodesDashboard)
    const order = [...current.order]
    const from = order.indexOf(fromId)
    const to = order.indexOf(toId)
    if (from < 0 || to < 0 || from === to) return
    order.splice(from, 1)
    order.splice(to, 0, fromId)
    await get().setNodesDashboardPrefs({ ...current, order })
  },
  setMenuBarWidgetPrefs: async (patch) => {
    const normalized = normalizeMenuBarWidgetPrefs({ ...get().menuBarWidget, ...patch })
    const next = await window.api.app.setDisplaySettings({ menuBarWidget: normalized })
    set(applyDisplay(next))
  },
  setChromeToolbarPrefs: async (prefs) => {
    const normalized = normalizeChromeToolbarPrefs(prefs)
    const next = await window.api.app.setDisplaySettings({ chromeToolbar: normalized })
    set(applyDisplay(next))
  },
  toggleChromeToolbarAction: async (id) => {
    const current = normalizeChromeToolbarPrefs(get().chromeToolbar)
    const visible = { ...current.visible, [id]: !current.visible[id] }
    await get().setChromeToolbarPrefs({ ...current, visible })
  },
  reorderChromeToolbarActions: async (fromId, toId) => {
    const current = normalizeChromeToolbarPrefs(get().chromeToolbar)
    const order = [...current.order]
    const from = order.indexOf(fromId)
    const to = order.indexOf(toId)
    if (from < 0 || to < 0 || from === to) return
    order.splice(from, 1)
    order.splice(to, 0, fromId)
    await get().setChromeToolbarPrefs({ ...current, order })
  },
  setResourceNavOrder: async (order) => {
    const normalized = normalizeResourceNavOrder(order)
    const next = await window.api.app.setDisplaySettings({ resourceNavOrder: normalized })
    set(applyDisplay(next))
  },
  reorderResourceNavItem: async (fromId, toId) => {
    const order = [...normalizeResourceNavOrder(get().resourceNavOrder)]
    const from = order.indexOf(fromId)
    const to = order.indexOf(toId)
    if (from < 0 || to < 0 || from === to) return
    order.splice(from, 1)
    order.splice(to, 0, fromId)
    await get().setResourceNavOrder(order)
  },
  resetResourceNavOrder: async () => {
    await get().setResourceNavOrder(normalizeResourceNavOrder(null))
  },
  setShortcut: async (action, binding) => {
    const current = normalizeKeyboardShortcuts(get().keyboardShortcuts)
    const next: KeyboardShortcuts = { ...current, [action]: binding }
    for (const id of Object.keys(next) as ShortcutActionId[]) {
      if (id === action) continue
      if (bindingsEqual(next[id], binding)) {
        next[id] = current[action]
      }
    }
    const saved = await window.api.app.setDisplaySettings({ keyboardShortcuts: next })
    set(applyDisplay(saved))
  },
  resetShortcuts: async () => {
    const saved = await window.api.app.setDisplaySettings({
      keyboardShortcuts: normalizeKeyboardShortcuts(null)
    })
    set(applyDisplay(saved))
  },
  setLocale: async (locale) => {
    const saved = await window.api.app.setDisplaySettings({ locale: normalizeAppLocale(locale) })
    const applied = applyDisplay(saved)
    set(applied)
    await syncLocale(applied.locale)
  },
  setKubeconfigScanPath: async (path) => {
    const next = await window.api.app.setDisplaySettings({ kubeconfigScanPath: path })
    set(applyDisplay(next))
  },
  setWindowGlass: async (patch) => {
    const windowGlass = normalizeWindowGlassPrefs({ ...get().windowGlass, ...patch })
    // Applied before the round trip, so a slider drag follows the pointer.
    applyWindowGlassToDocument(windowGlass)
    set({ windowGlass })
    const next = await window.api.app.setDisplaySettings({ windowGlass })
    set(applyDisplay(next))
  }
}))
