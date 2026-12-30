import { create } from 'zustand'
import type { ResourceKind } from '@shared/resourceKinds'
import type { ResourceListItem } from '@shared/types/resource'
import type { ResourceMutationTarget } from '@shared/types/resourceMutation'

export interface TerminalTabState {
  id: string
  kind: 'terminal'
  title: string
  clusterId: string
}

export interface YamlTabState {
  id: string
  kind: 'yaml'
  title: string
  clusterId: string
  mode: 'edit' | 'create'
  target?: ResourceMutationTarget
  namespace: string
  name?: string
  initialYaml: string
  /** React Query key of the list this edit/create affects — invalidated (only this key) on success. */
  listQueryKey: unknown[]
}

export interface ResourceDetailTabState {
  id: string
  kind: 'resource-detail'
  title: string
  clusterId: string
  resourceKind: ResourceKind
  namespace: string
  item: ResourceListItem
}

export type BottomPanelTab = TerminalTabState | YamlTabState | ResourceDetailTabState

export interface OpenYamlEditorParams {
  title: string
  clusterId: string
  mode: 'edit' | 'create'
  target?: ResourceMutationTarget
  namespace: string
  name?: string
  initialYaml: string
  listQueryKey: unknown[]
}

export interface OpenResourceDetailParams {
  clusterId: string
  resourceKind: ResourceKind
  namespace: string
  item: ResourceListItem
}

export interface PanelState {
  tabs: BottomPanelTab[]
  activeTabId: string | null
  /** The panel is put away while its terminals keep running. */
  hidden: boolean
  /** Terminals opened so far, for the next tab's number. */
  terminalCount: number
}

export const EMPTY_PANEL: PanelState = { tabs: [], activeTabId: null, hidden: false, terminalCount: 0 }

interface BottomPanelStore {
  /**
   * One panel per cluster, kept here and not in the cluster's view: the view is taken down whenever
   * another cluster is shown, and a terminal tab has to survive that.
   */
  panels: Record<string, PanelState>
  addTerminalTab: (clusterId: string) => string
  /** Give a terminal that already runs its tab back (after a reload, or from the sessions list). */
  adoptTerminal: (clusterId: string, id: string, title: string) => void
  openYamlEditor: (panelId: string, params: OpenYamlEditorParams) => void
  openResourceDetail: (panelId: string, params: OpenResourceDetailParams) => void
  closeTab: (clusterId: string, id: string) => void
  setActiveTab: (clusterId: string, id: string) => void
  /** Put the panel away: editors and details close, terminals stay and keep running. */
  hide: (clusterId: string) => void
  show: (clusterId: string) => void
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export const useBottomPanelStore = create<BottomPanelStore>((set, get) => {
  const update = (clusterId: string, change: (panel: PanelState) => PanelState): void =>
    set((state) => {
      const current = state.panels[clusterId] ?? EMPTY_PANEL
      const next = change(current)
      return next === current ? state : { panels: { ...state.panels, [clusterId]: next } }
    })

  return {
    panels: {},

    addTerminalTab: (clusterId) => {
      const id = newId('term')
      update(clusterId, (panel) => {
        const terminalCount = panel.terminalCount + 1
        const tab: TerminalTabState = { id, kind: 'terminal', title: `Terminal ${terminalCount}`, clusterId }
        return { tabs: [...panel.tabs, tab], activeTabId: id, hidden: false, terminalCount }
      })
      return id
    },

    adoptTerminal: (clusterId, id, title) =>
      update(clusterId, (panel) => {
        if (panel.tabs.some((tab) => tab.id === id)) return panel
        const numbered = /^Terminal (\d+)$/.exec(title)
        return {
          ...panel,
          tabs: [...panel.tabs, { id, kind: 'terminal', title, clusterId }],
          activeTabId: panel.activeTabId ?? id,
          terminalCount: Math.max(panel.terminalCount, numbered ? Number(numbered[1]) : 0)
        }
      }),

    openYamlEditor: (panelId, params) =>
      update(panelId, (panel) => {
        const id = newId('yaml')
        return { ...panel, tabs: [...panel.tabs, { id, kind: 'yaml', ...params }], activeTabId: id, hidden: false }
      }),

    openResourceDetail: (panelId, params) =>
      update(panelId, (panel) => {
        const isDetailOf = (tab: BottomPanelTab, sameItem: boolean): tab is ResourceDetailTabState =>
          tab.kind === 'resource-detail' &&
          tab.clusterId === params.clusterId &&
          tab.resourceKind === params.resourceKind &&
          (!sameItem || tab.item.id === params.item.id)
        // One open node detail follows the node you click. Other kinds keep their own tabs.
        const reuse =
          panel.tabs.find((tab) => isDetailOf(tab, true)) ??
          (params.resourceKind === 'Nodes' ? panel.tabs.find((tab) => isDetailOf(tab, false)) : undefined)
        if (reuse) {
          return {
            ...panel,
            hidden: false,
            activeTabId: reuse.id,
            tabs: panel.tabs.map((tab) =>
              tab.id === reuse.id && tab.kind === 'resource-detail'
                ? { ...tab, title: params.item.name, namespace: params.namespace, item: params.item }
                : tab
            )
          }
        }
        const id = newId('detail')
        const tab: ResourceDetailTabState = { id, kind: 'resource-detail', title: params.item.name, ...params }
        return { ...panel, tabs: [...panel.tabs, tab], activeTabId: id, hidden: false }
      }),

    closeTab: (clusterId, id) =>
      update(clusterId, (panel) => {
        const index = panel.tabs.findIndex((tab) => tab.id === id)
        if (index < 0) return panel
        const tabs = panel.tabs.filter((tab) => tab.id !== id)
        const activeTabId =
          panel.activeTabId === id ? (tabs[Math.max(0, index - 1)]?.id ?? null) : panel.activeTabId
        return { ...panel, tabs, activeTabId, hidden: tabs.length > 0 && panel.hidden }
      }),

    setActiveTab: (clusterId, id) =>
      update(clusterId, (panel) =>
        panel.tabs.some((tab) => tab.id === id) ? { ...panel, activeTabId: id, hidden: false } : panel
      ),

    hide: (clusterId) =>
      update(clusterId, (panel) => {
        const tabs = panel.tabs.filter((tab) => tab.kind === 'terminal')
        if (tabs.length === 0) return { ...panel, tabs, activeTabId: null, hidden: false }
        const activeTabId = tabs.some((tab) => tab.id === panel.activeTabId) ? panel.activeTabId : tabs[tabs.length - 1].id
        return { ...panel, tabs, activeTabId, hidden: true }
      }),

    show: (clusterId) => {
      if (get().panels[clusterId]?.hidden) update(clusterId, (panel) => ({ ...panel, hidden: false }))
    }
  }
})
