import { createContext, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import {
  EMPTY_PANEL,
  useBottomPanelStore,
  type BottomPanelTab,
  type OpenResourceDetailParams,
  type OpenYamlEditorParams
} from '../../stores/bottomPanelStore'
import { closeShellSession } from '../Terminal/shellTerminals'

export type {
  BottomPanelTab,
  ResourceDetailTabState,
  TerminalTabState,
  YamlTabState
} from '../../stores/bottomPanelStore'

interface BottomPanelContextValue {
  tabs: BottomPanelTab[]
  activeTabId: string | null
  /** The panel is put away; its terminals are still running. */
  hidden: boolean
  addTerminalTab: () => void
  openYamlEditor: (params: OpenYamlEditorParams) => void
  openResourceDetail: (params: OpenResourceDetailParams) => void
  /** Closing a terminal tab ends its shell. */
  closeTab: (id: string) => void
  setActiveTab: (id: string) => void
  /** Put the panel away. Editors and details close; terminals keep running and come back with `show`. */
  closeAll: () => void
  show: () => void
}

const BottomPanelContext = createContext<BottomPanelContextValue | null>(null)

/**
 * One cluster's docked panel. Its tabs live in a store keyed by cluster, so a terminal opened under
 * one cluster is never shown under another and is still there when its cluster is shown again.
 */
export function BottomPanelProvider({ children, clusterId }: { children: ReactNode; clusterId: string }): React.JSX.Element {
  const panel = useBottomPanelStore((s) => s.panels[clusterId] ?? EMPTY_PANEL)
  const actions = useBottomPanelStore(
    useShallow((s) => ({
      addTerminalTab: s.addTerminalTab,
      openYamlEditor: s.openYamlEditor,
      openResourceDetail: s.openResourceDetail,
      closeTab: s.closeTab,
      setActiveTab: s.setActiveTab,
      hide: s.hide,
      show: s.show
    }))
  )

  const value = useMemo<BottomPanelContextValue>(
    () => ({
      tabs: panel.tabs,
      activeTabId: panel.activeTabId,
      hidden: panel.hidden,
      addTerminalTab: () => void actions.addTerminalTab(clusterId),
      openYamlEditor: (params) => actions.openYamlEditor(clusterId, params),
      openResourceDetail: (params) => actions.openResourceDetail(clusterId, params),
      closeTab: (id) => {
        const tab = useBottomPanelStore.getState().panels[clusterId]?.tabs.find((t) => t.id === id)
        if (tab?.kind === 'terminal') closeShellSession(id, 'terminal')
        actions.closeTab(clusterId, id)
      },
      setActiveTab: (id) => actions.setActiveTab(clusterId, id),
      closeAll: () => actions.hide(clusterId),
      show: () => actions.show(clusterId)
    }),
    [panel, actions, clusterId]
  )

  return <BottomPanelContext.Provider value={value}>{children}</BottomPanelContext.Provider>
}

export function useBottomPanel(): BottomPanelContextValue {
  const ctx = useContext(BottomPanelContext)
  if (!ctx) throw new Error('useBottomPanel must be used within a BottomPanelProvider')
  return ctx
}

/** Like `useBottomPanel`, but returns null instead of throwing when no provider is mounted above —
 * for components (e.g. dialogs rendered outside `AppShell`) that only want to open a YAML editor
 * opportunistically when the docked panel is available. */
export function useBottomPanelOptional(): BottomPanelContextValue | null {
  return useContext(BottomPanelContext)
}
