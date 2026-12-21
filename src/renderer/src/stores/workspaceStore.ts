import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { popRecentlyClosed, pushRecentlyClosed } from '../workspace/resourceWorkspaceModel'

/*
 * Per-cluster state of the tab workspace that the cluster store does not already hold: the
 * single-resource tabs (res:… panel ids), the "reopen closed tab" stack and the saved dockview
 * layout. Resource lists and built-in pages stay in the cluster store, so the sidebar, search
 * and Molly keep opening them exactly as before.
 *
 * Only ids, titles, parameters such as a tab's namespace, and geometry are persisted. Resource
 * content, logs and YAML are never written here.
 */

export interface ClusterWorkspaceState {
  resources: string[]
  recentlyClosed: string[]
  /** dockview's toJSON(), kept opaque here. */
  layout: unknown | null
}

const EMPTY: ClusterWorkspaceState = { resources: [], recentlyClosed: [], layout: null }

interface WorkspaceStore {
  /** The dockview workspace; off falls back to the classic resource tab bar. */
  enabled: boolean
  byCluster: Record<string, ClusterWorkspaceState>
  setEnabled: (enabled: boolean) => void
  get: (clusterId: string) => ClusterWorkspaceState
  openResource: (clusterId: string, id: string) => void
  closeResource: (clusterId: string, id: string) => void
  /** Remember any closed tab (list, page or resource) for "reopen closed tab". */
  noteClosed: (clusterId: string, id: string) => void
  /** Take the newest closed tab that isn't open now; the caller reopens it. */
  takeRecentlyClosed: (clusterId: string, openIds: string[]) => string | null
  saveLayout: (clusterId: string, layout: unknown) => void
  forgetCluster: (clusterId: string) => void
}

function patch(
  state: WorkspaceStore,
  clusterId: string,
  next: Partial<ClusterWorkspaceState>
): Pick<WorkspaceStore, 'byCluster'> {
  const current = state.byCluster[clusterId] ?? EMPTY
  return { byCluster: { ...state.byCluster, [clusterId]: { ...current, ...next } } }
}

export const useWorkspaceStore = create<WorkspaceStore>()(
  persist(
    (set, get) => ({
      enabled: true,
      byCluster: {},
      setEnabled: (enabled) => set({ enabled }),
      get: (clusterId) => get().byCluster[clusterId] ?? EMPTY,
      openResource: (clusterId, id) =>
        set((state) => {
          const current = state.byCluster[clusterId] ?? EMPTY
          if (current.resources.includes(id)) return {}
          return patch(state, clusterId, { resources: [...current.resources, id] })
        }),
      closeResource: (clusterId, id) =>
        set((state) => {
          const current = state.byCluster[clusterId] ?? EMPTY
          if (!current.resources.includes(id)) return {}
          return patch(state, clusterId, {
            resources: current.resources.filter((x) => x !== id),
            recentlyClosed: pushRecentlyClosed(current.recentlyClosed, id)
          })
        }),
      noteClosed: (clusterId, id) =>
        set((state) => {
          const current = state.byCluster[clusterId] ?? EMPTY
          return patch(state, clusterId, { recentlyClosed: pushRecentlyClosed(current.recentlyClosed, id) })
        }),
      takeRecentlyClosed: (clusterId, openIds) => {
        const current = get().byCluster[clusterId] ?? EMPTY
        const { id, stack } = popRecentlyClosed(current.recentlyClosed, openIds)
        set((state) => patch(state, clusterId, { recentlyClosed: stack }))
        return id
      },
      saveLayout: (clusterId, layout) => set((state) => patch(state, clusterId, { layout })),
      forgetCluster: (clusterId) =>
        set((state) => {
          const rest = { ...state.byCluster }
          delete rest[clusterId]
          return { byCluster: rest }
        })
    }),
    { name: 'ml.workspace.v1', version: 1 }
  )
)
