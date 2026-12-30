import { create } from 'zustand'
import type { ResourceKind } from '@shared/resourceKinds'
import type { ConnectionStatus, PersistedClusterEntry, PersistedUiState } from '@shared/types/cluster'
import type { ClusterSettings } from '@shared/types/clusterSettings'
import { mergeClusterSettings } from '@shared/types/clusterSettings'
import type { ResourceFocus, PendingNavigation, VirtualPageKey } from '@shared/types/navigation'
import type { KubeconfigSource } from '@shared/types/kubeconfig'
import { isNamespaceScoped } from '@shared/resourceKinds'
import {
  isSplittableVirtualPage,
  loadResourceTabPreferences,
  saveResourceTabPreferences,
  sortResourceKinds,
  type ResourceTabPreferences
} from '../utils/resourceTabPreferences'
import {
  SPLIT_RATIO_DEFAULT,
  clampSplitRatio,
  closeTabs,
  enterSplit,
  focusPane,
  leaveSplit,
  openInPane,
  restoreTabs,
  showCluster
} from './clusterSplit'

export interface ClusterEntry {
  id: string
  customName: string
  contextName: string
  source: KubeconfigSource
  endpoint?: string
  authFingerprint?: string
  logoUrl?: string
  backgroundId?: string
  backgroundCustomUrl?: string
  backgroundPanelOpacity?: number
  prometheusUrl?: string
  isFavorite: boolean
  status: ConnectionStatus
  errorMessage?: string
  serverVersion?: string
  namespaces?: string[]
  selectedNamespace: string
  selectedResourceKind: ResourceKind | null
  openResourceKinds: ResourceKind[]
  /** Overview / virtual pages open as tabs alongside resource kinds. */
  openVirtualPages: VirtualPageKey[]
  selectedVirtualPage: VirtualPageKey | null
  resourceFocus: ResourceFocus | null
  pendingNavigation: PendingNavigation | null
  lastOpenedAt?: string
  origin?: 'local' | 'org'
  remoteId?: string
  orgKubeconfigId?: string
  environment?: string
  localKubeconfigPath?: string
  settings?: ClusterSettings
}

interface ClusterStoreState {
  clusters: ClusterEntry[]
  openedTabs: string[]
  activeClusterId: string | null
  activeView: 'clusters' | 'tabs' | 'admin' | 'profile' | 'notes' | 'molly'
  splitView: boolean
  splitLeftClusterId: string | null
  splitRightClusterId: string | null
  focusedSplitPane: 'left' | 'right'
  /** Left pane's share of the split width, in percent. */
  splitRatio: number
  /** False while the window is too narrow for two panes. */
  splitAllowed: boolean
  /** Split was on when the window became too narrow; it returns when there is room again. */
  splitSuspended: boolean
  leftSidebarCollapsed: boolean
  resourceMenuCollapsed: boolean
  addClusterModalOpen: boolean
  /** Cluster tabs closed this session, newest last, for "Reopen closed tab". */
  recentlyClosedTabs: string[]

  addCluster: (entry: ClusterEntry) => void
  removeCluster: (id: string) => void
  openClusterTab: (id: string) => void
  closeClusterTab: (id: string) => void
  /** Close several tabs at once (Close others / to the right / all). */
  closeClusterTabs: (ids: string[]) => void
  reopenClosedTab: () => void
  moveOpenedTab: (id: string, index: number) => void
  /** Browser Ctrl+Tab: activate the next (1) or previous (-1) tab, wrapping around. */
  activateAdjacentTab: (direction: 1 | -1) => void
  /** Open the cluster tab at a 1-based position; 9 is always the last tab, as in a browser. */
  activateTabAt: (position: number) => void
  /** Show a tab in one split pane, turning split view on if needed. */
  openInSplitPane: (id: string, pane: 'left' | 'right') => void
  setActiveCluster: (id: string) => void
  setActiveView: (view: 'clusters' | 'tabs' | 'admin' | 'profile' | 'notes' | 'molly') => void
  enableSplitView: () => void
  disableSplitView: () => void
  /** Focus a pane; its cluster becomes the active one. */
  setFocusedSplitPane: (pane: 'left' | 'right') => void
  setSplitRatio: (ratio: number) => void
  /** Told by the layout whether the window has room for two panes. */
  setSplitAllowed: (allowed: boolean) => void
  setLeftSidebarCollapsed: (collapsed: boolean) => void
  setResourceMenuCollapsed: (collapsed: boolean) => void
  setAddClusterModalOpen: (open: boolean) => void
  toggleFavorite: (id: string) => void
  updateClusterMeta: (
    id: string,
    patch: Partial<
      Pick<
        ClusterEntry,
        | 'customName'
        | 'logoUrl'
        | 'prometheusUrl'
        | 'backgroundId'
        | 'backgroundCustomUrl'
        | 'backgroundPanelOpacity'
        | 'settings'
        | 'environment'
      >
    >
  ) => void
  updateClusterSource: (id: string, source: KubeconfigSource) => void
  setClusterStatus: (id: string, status: ConnectionStatus, errorMessage?: string) => void
  setClusterConnected: (id: string, serverVersion: string, namespaces: string[], endpoint?: string) => void
  setClusterNamespaces: (id: string, namespaces: string[]) => void
  setSelectedNamespace: (id: string, namespace: string) => void
  setSelectedResourceKind: (id: string, kind: ResourceKind) => void
  openResourceKind: (id: string, kind: ResourceKind) => void
  closeResourceKind: (id: string, kind: ResourceKind) => void
  closeAllResourceKinds: (id: string) => void
  openVirtualPage: (id: string, page: VirtualPageKey) => void
  closeVirtualPage: (id: string, page: VirtualPageKey) => void
  reorderVirtualPages: (id: string, pages: VirtualPageKey[]) => void
  setSelectedVirtualPage: (id: string, page: VirtualPageKey | null) => void
  navigateToResource: (id: string, focus: ResourceFocus) => void
  navigateToHelmRelease: (id: string, namespace: string, name: string) => void
  navigateToDynamicResource: (
    id: string,
    focus: import('@shared/types/navigation').DynamicResourceFocus
  ) => void
  navigateToCrd: (id: string, crdName: string) => void
  /**
   * Single atomic update for Molly/UI navigation so ClusterView never mounts
   * with empty kinds/pages (intermediate empty/black content).
   */
  applyMollyClusterNav: (
    id: string,
    nav: {
      namespace?: string
      kind?: ResourceKind
      name?: string
      virtualPage?: VirtualPageKey
    }
  ) => void
  clearPendingNavigation: (id: string) => void
  clearResourceFocus: (id: string) => void
  reorderResourceKinds: (id: string, kinds: ResourceKind[]) => void
  getResourceTabPrefs: (id: string) => import('../utils/resourceTabPreferences').ResourceTabPreferences
  updateResourceTabPrefs: (
    id: string,
    patch: Partial<import('../utils/resourceTabPreferences').ResourceTabPreferences>
  ) => void
  hydrateFromPersistence: (entries: PersistedClusterEntry[]) => void
  hydrateUiState: (uiState: PersistedUiState) => void
}

/** Tab state after closing `ids` (see `closeTabs`), with the closed tabs remembered for "Reopen closed tab". */
function closeTabsState(state: ClusterStoreState, ids: string[]): Partial<ClusterStoreState> {
  const patch = closeTabs(state, ids)
  if (!patch) return {}
  const closed = state.openedTabs.filter((t) => ids.includes(t))
  const recentlyClosedTabs = [...state.recentlyClosedTabs.filter((t) => !closed.includes(t)), ...closed].slice(-10)
  return { ...patch, recentlyClosedTabs }
}

function updateCluster(clusters: ClusterEntry[], id: string, patch: Partial<ClusterEntry>): ClusterEntry[] {
  return clusters.map((c) => (c.id === id ? { ...c, ...patch } : c))
}

export const useClusterStore = create<ClusterStoreState>((set) => ({
  clusters: [],
  openedTabs: [],
  activeClusterId: null,
  activeView: 'clusters',
  splitView: false,
  splitLeftClusterId: null,
  splitRightClusterId: null,
  focusedSplitPane: 'left',
  splitRatio: SPLIT_RATIO_DEFAULT,
  splitAllowed: true,
  splitSuspended: false,
  leftSidebarCollapsed: false,
  resourceMenuCollapsed: false,
  addClusterModalOpen: false,
  recentlyClosedTabs: [],

  addCluster: (entry) => set((state) => ({ clusters: [...state.clusters, entry] })),

  removeCluster: (id) =>
    set((state) => ({
      // Its tab closes like any other, so a split pane never keeps the id of a cluster that is gone.
      ...closeTabsState(state, [id]),
      clusters: state.clusters.filter((c) => c.id !== id),
      recentlyClosedTabs: state.recentlyClosedTabs.filter((t) => t !== id)
    })),

  openClusterTab: (id) =>
    set((state) => {
      const openedTabs = state.openedTabs.includes(id) ? state.openedTabs : [...state.openedTabs, id]
      return {
        openedTabs,
        ...showCluster(state, id),
        activeView: 'tabs',
        clusters: updateCluster(state.clusters, id, { lastOpenedAt: new Date().toISOString() })
      }
    }),

  closeClusterTab: (id) => set((state) => closeTabsState(state, [id])),

  closeClusterTabs: (ids) => set((state) => closeTabsState(state, ids)),

  reopenClosedTab: () =>
    set((state) => {
      const stack = [...state.recentlyClosedTabs]
      let id = stack.pop()
      // Skip clusters removed since they were closed.
      while (id && !state.clusters.some((c) => c.id === id)) id = stack.pop()
      if (!id) return { recentlyClosedTabs: stack }
      const openedTabs = state.openedTabs.includes(id) ? state.openedTabs : [...state.openedTabs, id]
      return { openedTabs, ...showCluster(state, id), activeView: 'tabs', recentlyClosedTabs: stack }
    }),

  moveOpenedTab: (id, index) =>
    set((state) => {
      const from = state.openedTabs.indexOf(id)
      if (from < 0) return state
      const openedTabs = state.openedTabs.filter((t) => t !== id)
      openedTabs.splice(Math.max(0, Math.min(index, openedTabs.length)), 0, id)
      return { openedTabs }
    }),

  activateAdjacentTab: (direction) => {
    const state = useClusterStore.getState()
    const tabs = state.openedTabs
    if (tabs.length < 2) return
    const current = state.activeClusterId ? tabs.indexOf(state.activeClusterId) : -1
    const next = tabs[(current + direction + tabs.length) % tabs.length]
    if (state.activeView !== 'tabs') state.setActiveView('tabs')
    state.setActiveCluster(next)
  },

  activateTabAt: (position) => {
    const state = useClusterStore.getState()
    const tabs = state.openedTabs
    const id = position >= 9 ? tabs[tabs.length - 1] : tabs[position - 1]
    if (!id) return
    if (state.activeView !== 'tabs') state.setActiveView('tabs')
    state.setActiveCluster(id)
  },

  openInSplitPane: (id, pane) =>
    set((state) => {
      const patch = state.splitAllowed ? openInPane(state, id, pane) : null
      return patch ? { ...patch, activeView: 'tabs' } : state
    }),

  setActiveCluster: (id) => set((state) => showCluster(state, id)),

  setActiveView: (view) => set({ activeView: view }),

  enableSplitView: () => set((state) => (state.splitAllowed ? enterSplit(state) : null) ?? state),

  disableSplitView: () => set((state) => ({ ...leaveSplit(state), splitSuspended: false })),

  setFocusedSplitPane: (pane) => set((state) => focusPane(state, pane) ?? state),

  setSplitRatio: (ratio) =>
    set((state) => {
      const splitRatio = clampSplitRatio(ratio)
      return splitRatio === state.splitRatio ? state : { splitRatio }
    }),

  setSplitAllowed: (allowed) =>
    set((state) => {
      if (!allowed) {
        if (!state.splitAllowed && !state.splitView) return state
        // The pane ids stay as they are, so the same two clusters return when there is room again.
        return { ...leaveSplit(state), splitAllowed: false, splitSuspended: state.splitSuspended || state.splitView }
      }
      if (state.splitAllowed && !state.splitSuspended) return state
      return { ...(state.splitSuspended ? enterSplit(state) : null), splitAllowed: true, splitSuspended: false }
    }),

  setLeftSidebarCollapsed: (collapsed) => set({ leftSidebarCollapsed: collapsed }),

  setResourceMenuCollapsed: (collapsed) => set({ resourceMenuCollapsed: collapsed }),
  setAddClusterModalOpen: (open) => set({ addClusterModalOpen: open }),

  toggleFavorite: (id) =>
    set((state) => {
      const clusters = state.clusters.map((c) =>
        c.id === id ? { ...c, isFavorite: !c.isFavorite } : c
      )
      const updated = clusters.find((c) => c.id === id)
      if (updated) {
        // The store merges by key: only the flag changes here, so the optional fields stay out
        // (the other keys are required by the update type).
        void window.api.clusterStore.update({
          id: updated.id,
          customName: updated.customName,
          contextName: updated.contextName,
          source: updated.source,
          isFavorite: updated.isFavorite,
          selectedNamespace: updated.selectedNamespace,
          selectedResourceKind: updated.selectedResourceKind
        })
      }
      return { clusters }
    }),

  updateClusterMeta: (id, patch) => set((state) => ({ clusters: updateCluster(state.clusters, id, patch) })),

  updateClusterSource: (id, source) => set((state) => ({ clusters: updateCluster(state.clusters, id, { source }) })),

  setClusterStatus: (id, status, errorMessage) =>
    set((state) => ({ clusters: updateCluster(state.clusters, id, { status, errorMessage }) })),

  setClusterConnected: (id, serverVersion, namespaces, endpoint) =>
    set((state) => ({
      clusters: updateCluster(state.clusters, id, {
        status: 'connected',
        serverVersion,
        namespaces,
        endpoint,
        errorMessage: undefined
      })
    })),

  setClusterNamespaces: (id, namespaces) =>
    set((state) => ({ clusters: updateCluster(state.clusters, id, { namespaces }) })),

  setSelectedNamespace: (id, namespace) =>
    set((state) => ({ clusters: updateCluster(state.clusters, id, { selectedNamespace: namespace }) })),

  setSelectedResourceKind: (id, kind) =>
    set((state) => ({
      clusters: updateCluster(state.clusters, id, { selectedResourceKind: kind, selectedVirtualPage: null })
    })),

  openResourceKind: (id, kind) =>
    set((state) => {
      const cluster = state.clusters.find((c) => c.id === id)
      if (!cluster) return {}
      const prefs = loadResourceTabPreferences(id)
      let openResourceKinds = cluster.openResourceKinds.includes(kind)
        ? cluster.openResourceKinds
        : [...cluster.openResourceKinds, kind]
      openResourceKinds = sortResourceKinds(openResourceKinds, prefs.pinned)
      return {
        clusters: updateCluster(state.clusters, id, {
          openResourceKinds,
          selectedResourceKind: kind,
          selectedVirtualPage: null
        })
      }
    }),

  closeResourceKind: (id, kind) =>
    set((state) => {
      const cluster = state.clusters.find((c) => c.id === id)
      if (!cluster) return {}
      const prefs = loadResourceTabPreferences(id)
      if (prefs.pinned.includes(kind)) return {}
      const openResourceKinds = cluster.openResourceKinds.filter((k) => k !== kind)
      const selectedResourceKind =
        cluster.selectedResourceKind === kind
          ? (openResourceKinds.length > 0 ? openResourceKinds[0] : null)
          : cluster.selectedResourceKind
      const patch: Partial<ResourceTabPreferences> = {}
      if (prefs.splitLeftKind === kind) patch.splitLeftKind = selectedResourceKind
      if (prefs.splitRightKind === kind) patch.splitRightKind = selectedResourceKind
      if (openResourceKinds.length + cluster.openVirtualPages.filter(isSplittableVirtualPage).length < 2) {
        patch.splitView = false
      }
      if (Object.keys(patch).length > 0) {
        saveResourceTabPreferences(id, { ...prefs, ...patch })
      }
      return { clusters: updateCluster(state.clusters, id, { openResourceKinds, selectedResourceKind }) }
    }),

  closeAllResourceKinds: (id) =>
    set((state) => {
      const cluster = state.clusters.find((c) => c.id === id)
      if (!cluster) return {}
      const prefs = loadResourceTabPreferences(id)
      const openResourceKinds = cluster.openResourceKinds.filter((k) => prefs.pinned.includes(k))
      if (openResourceKinds.length === cluster.openResourceKinds.length) return {}
      const selectedResourceKind = openResourceKinds[0] ?? null
      const keepSplit =
        openResourceKinds.length + cluster.openVirtualPages.filter(isSplittableVirtualPage).length >= 2
      const patch: Partial<ResourceTabPreferences> = keepSplit ? {} : { splitView: false }
      if (prefs.splitLeftKind && !openResourceKinds.includes(prefs.splitLeftKind)) {
        patch.splitLeftKind = selectedResourceKind
      }
      if (prefs.splitRightKind && !openResourceKinds.includes(prefs.splitRightKind)) {
        patch.splitRightKind = selectedResourceKind
      }
      saveResourceTabPreferences(id, { ...prefs, ...patch })
      return { clusters: updateCluster(state.clusters, id, { openResourceKinds, selectedResourceKind }) }
    }),

  reorderResourceKinds: (id, kinds) =>
    set((state) => {
      const cluster = state.clusters.find((c) => c.id === id)
      if (!cluster) return {}
      const valid = kinds.filter((k) => cluster.openResourceKinds.includes(k))
      if (valid.length !== cluster.openResourceKinds.length) return {}
      return { clusters: updateCluster(state.clusters, id, { openResourceKinds: valid }) }
    }),

  getResourceTabPrefs: (id) => loadResourceTabPreferences(id),

  updateResourceTabPrefs: (id, patch) => {
    const current = loadResourceTabPreferences(id)
    saveResourceTabPreferences(id, { ...current, ...patch })
  },

  openVirtualPage: (id, page) =>
    set((state) => {
      const cluster = state.clusters.find((c) => c.id === id)
      if (!cluster) return {}
      const resolved =
        page === 'helmReleases' ? 'helmCharts' : page === 'operatorResources' ? 'dynamicCustomResources' : page
      const remaining = cluster.openVirtualPages.filter(
        (p) => p !== 'helmReleases' && p !== 'operatorResources'
      )
      const openVirtualPages = remaining.includes(resolved) ? remaining : [...remaining, resolved]
      return {
        clusters: updateCluster(state.clusters, id, {
          openVirtualPages,
          selectedVirtualPage: resolved
        })
      }
    }),

  reorderVirtualPages: (id, pages) =>
    set((state) => {
      const cluster = state.clusters.find((c) => c.id === id)
      if (!cluster) return {}
      const valid = pages.filter((p) => cluster.openVirtualPages.includes(p))
      if (valid.length !== cluster.openVirtualPages.length) return {}
      return { clusters: updateCluster(state.clusters, id, { openVirtualPages: valid }) }
    }),

  closeVirtualPage: (id, page) =>
    set((state) => {
      const cluster = state.clusters.find((c) => c.id === id)
      if (!cluster) return {}
      const openVirtualPages = cluster.openVirtualPages.filter((p) => p !== page)
      let selectedVirtualPage = cluster.selectedVirtualPage
      if (selectedVirtualPage === page) {
        selectedVirtualPage = openVirtualPages[0] ?? null
      }
      const prefs = loadResourceTabPreferences(id)
      const tabPatch: Partial<ResourceTabPreferences> = {}
      if (prefs.splitLeftPage === page) tabPatch.splitLeftPage = null
      if (prefs.splitRightPage === page) tabPatch.splitRightPage = null
      if (cluster.openResourceKinds.length + openVirtualPages.filter(isSplittableVirtualPage).length < 2) {
        tabPatch.splitView = false
      }
      if (Object.keys(tabPatch).length > 0) {
        saveResourceTabPreferences(id, { ...prefs, ...tabPatch })
      }
      const patch: Partial<ClusterEntry> = { openVirtualPages, selectedVirtualPage }
      if (
        selectedVirtualPage == null &&
        cluster.selectedResourceKind == null &&
        cluster.openResourceKinds[0]
      ) {
        patch.selectedResourceKind = cluster.openResourceKinds[0]
      }
      return { clusters: updateCluster(state.clusters, id, patch) }
    }),

  setSelectedVirtualPage: (id, page) =>
    set((state) => ({
      clusters: updateCluster(state.clusters, id, { selectedVirtualPage: page })
    })),

  navigateToResource: (id, focus) =>
    set((state) => {
      const cluster = state.clusters.find((c) => c.id === id)
      if (!cluster) return {}
      const prefs = loadResourceTabPreferences(id)
      let openResourceKinds = cluster.openResourceKinds.includes(focus.kind)
        ? cluster.openResourceKinds
        : [...cluster.openResourceKinds, focus.kind]
      openResourceKinds = sortResourceKinds(openResourceKinds, prefs.pinned)
      const selectedNamespace =
        isNamespaceScoped(focus.kind) && focus.namespace ? focus.namespace : cluster.selectedNamespace
      return {
        openedTabs: state.openedTabs.includes(id) ? state.openedTabs : [...state.openedTabs, id],
        ...showCluster(state, id),
        activeView: 'tabs',
        clusters: updateCluster(state.clusters, id, {
          openResourceKinds,
          selectedResourceKind: focus.kind,
          selectedVirtualPage: null,
          selectedNamespace,
          resourceFocus: focus,
          pendingNavigation: null
        })
      }
    }),

  applyMollyClusterNav: (id, nav) =>
    set((state) => {
      const cluster = state.clusters.find((c) => c.id === id)
      if (!cluster) return {}
      const prefs = loadResourceTabPreferences(id)
      const openedTabs = state.openedTabs.includes(id) ? state.openedTabs : [...state.openedTabs, id]
      const now = new Date().toISOString()

      // Prefer concrete resource kind over virtualPage when both are present —
      // LLMs often send both and virtualPage would win with an empty/wrong view.
      if (nav.kind && nav.name) {
        let openResourceKinds = cluster.openResourceKinds.includes(nav.kind)
          ? cluster.openResourceKinds
          : [...cluster.openResourceKinds, nav.kind]
        openResourceKinds = sortResourceKinds(openResourceKinds, prefs.pinned)
        const selectedNamespace =
          isNamespaceScoped(nav.kind) && nav.namespace ? nav.namespace : cluster.selectedNamespace
        return {
          openedTabs,
          ...showCluster(state, id),
          activeView: 'tabs' as const,
          clusters: updateCluster(state.clusters, id, {
            lastOpenedAt: now,
            openResourceKinds,
            selectedResourceKind: nav.kind,
            selectedVirtualPage: null,
            selectedNamespace,
            resourceFocus: {
              kind: nav.kind,
              namespace: isNamespaceScoped(nav.kind) ? nav.namespace || selectedNamespace || '' : '',
              name: nav.name
            },
            pendingNavigation: null
          })
        }
      }

      if (nav.kind) {
        let openResourceKinds = cluster.openResourceKinds.includes(nav.kind)
          ? cluster.openResourceKinds
          : [...cluster.openResourceKinds, nav.kind]
        openResourceKinds = sortResourceKinds(openResourceKinds, prefs.pinned)
        const patch: Partial<ClusterEntry> = {
          lastOpenedAt: now,
          openResourceKinds,
          selectedResourceKind: nav.kind,
          selectedVirtualPage: null,
          resourceFocus: null,
          pendingNavigation: null
        }
        if (nav.namespace) {
          patch.selectedNamespace = nav.namespace
        }
        return {
          openedTabs,
          ...showCluster(state, id),
          activeView: 'tabs' as const,
          clusters: updateCluster(state.clusters, id, patch)
        }
      }

      if (nav.virtualPage) {
        const resolved =
          nav.virtualPage === 'helmReleases'
            ? 'helmCharts'
            : nav.virtualPage === 'operatorResources'
              ? 'dynamicCustomResources'
              : nav.virtualPage
        const remaining = cluster.openVirtualPages.filter(
          (p) => p !== 'helmReleases' && p !== 'operatorResources'
        )
        const openVirtualPages = remaining.includes(resolved) ? remaining : [...remaining, resolved]
        const patch: Partial<ClusterEntry> = {
          lastOpenedAt: now,
          openVirtualPages,
          selectedVirtualPage: resolved,
          resourceFocus: null,
          pendingNavigation: null
        }
        if (nav.namespace) {
          patch.selectedNamespace = nav.namespace
        }
        return {
          openedTabs,
          ...showCluster(state, id),
          activeView: 'tabs' as const,
          clusters: updateCluster(state.clusters, id, patch)
        }
      }

      // Cluster tab only — always land on Pods so the content pane is never empty.
      let openResourceKinds = cluster.openResourceKinds.includes('Pods')
        ? cluster.openResourceKinds
        : [...cluster.openResourceKinds, 'Pods' as const]
      openResourceKinds = sortResourceKinds(openResourceKinds, prefs.pinned)
      const patch: Partial<ClusterEntry> = {
        lastOpenedAt: now,
        openResourceKinds,
        selectedResourceKind: 'Pods',
        selectedVirtualPage: null,
        resourceFocus: null,
        pendingNavigation: null
      }
      if (nav.namespace) {
        patch.selectedNamespace = nav.namespace
      }
      return {
        openedTabs,
        ...showCluster(state, id),
        activeView: 'tabs' as const,
        clusters: updateCluster(state.clusters, id, patch)
      }
    }),

  navigateToHelmRelease: (id, namespace, name) =>
    set((state) => ({
      openedTabs: state.openedTabs.includes(id) ? state.openedTabs : [...state.openedTabs, id],
      ...showCluster(state, id),
      activeView: 'tabs',
      clusters: updateCluster(state.clusters, id, {
        pendingNavigation: { virtualPage: 'helmCharts', helmRelease: { namespace, name } },
        resourceFocus: null
      })
    })),

  navigateToDynamicResource: (id, focus) =>
    set((state) => ({
      openedTabs: state.openedTabs.includes(id) ? state.openedTabs : [...state.openedTabs, id],
      ...showCluster(state, id),
      activeView: 'tabs',
      clusters: updateCluster(state.clusters, id, {
        selectedNamespace: focus.namespaced && focus.namespace ? focus.namespace : state.clusters.find((c) => c.id === id)?.selectedNamespace ?? 'ALL',
        pendingNavigation: { virtualPage: 'dynamicCustomResources', dynamicResource: focus },
        resourceFocus: null
      })
    })),

  navigateToCrd: (id, crdName) =>
    set((state) => ({
      openedTabs: state.openedTabs.includes(id) ? state.openedTabs : [...state.openedTabs, id],
      ...showCluster(state, id),
      activeView: 'tabs',
      clusters: updateCluster(state.clusters, id, {
        pendingNavigation: { virtualPage: 'dynamicCustomResources' },
        resourceFocus: null
      })
    })),

  clearPendingNavigation: (id) =>
    set((state) => ({ clusters: updateCluster(state.clusters, id, { pendingNavigation: null }) })),

  clearResourceFocus: (id) =>
    set((state) => ({ clusters: updateCluster(state.clusters, id, { resourceFocus: null }) })),

  hydrateFromPersistence: (entries) =>
    set({
      clusters: entries.map((entry) => ({
        id: entry.id,
        customName: entry.customName,
        contextName: entry.contextName,
        source: entry.source,
        endpoint: entry.endpoint,
        authFingerprint: entry.authFingerprint,
        logoUrl: entry.logoUrl,
        backgroundId: entry.backgroundId,
        backgroundCustomUrl: entry.backgroundCustomUrl,
        backgroundPanelOpacity: entry.backgroundPanelOpacity,
        prometheusUrl: entry.prometheusUrl,
        isFavorite: entry.isFavorite,
        status: 'idle',
        selectedNamespace: entry.selectedNamespace ?? 'ALL',
        selectedResourceKind: entry.selectedResourceKind,
        openResourceKinds: entry.selectedResourceKind ? [entry.selectedResourceKind] : [],
        openVirtualPages: [],
        selectedVirtualPage: null,
        resourceFocus: null,
        pendingNavigation: null,
        origin: entry.origin,
        remoteId: entry.remoteId,
        orgKubeconfigId: entry.orgKubeconfigId,
        environment: entry.environment,
        localKubeconfigPath: entry.localKubeconfigPath,
        settings: mergeClusterSettings(entry.settings)
      }))
    }),

  hydrateUiState: (uiState) =>
    set((state) => {
      const tabs = restoreTabs(uiState)
      // A saved split waits for room in a narrow window, as it does when the window shrinks.
      const paused = tabs.splitView && !state.splitAllowed
      return {
        ...tabs,
        ...(paused ? leaveSplit(tabs) : null),
        splitSuspended: paused,
        activeView: uiState.activeView,
        leftSidebarCollapsed: uiState.leftSidebarCollapsed ?? false,
        resourceMenuCollapsed: uiState.resourceMenuCollapsed ?? false
      }
    })
}))
