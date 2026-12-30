import type { PersistedClusterEntry } from '@shared/types/cluster'
import { persistedUiState } from './stores/clusterSplit'
import { useClusterStore } from './stores/clusterStore'

/** Apply main-process dedupe result to renderer store + persisted UI tabs. */
export function applyDedupeResult(result: { clusters: PersistedClusterEntry[] }): void {
  const store = useClusterStore.getState()
  store.hydrateFromPersistence(result.clusters)
  const kept = new Set(result.clusters.map((c) => c.id))
  // A dropped duplicate goes the way of any removed cluster, so its tab and split pane are released.
  for (const id of store.openedTabs) {
    if (!kept.has(id)) store.removeCluster(id)
  }
  void window.api.uiState.set(persistedUiState(useClusterStore.getState()))
}
