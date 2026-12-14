import type { KubeconfigSource } from '@shared/types/kubeconfig'
import { queryClient } from './queries/queryClient'
import { cancelClusterQueries } from './queries/cancelClusterQueries'
import { mergeClusterSettings } from '@shared/types/clusterSettings'
import { useClusterStore } from './stores/clusterStore'
import { usePodMetricsHistoryStore } from './stores/podMetricsHistoryStore'
import { useNodeMetricsHistoryStore } from './stores/nodeMetricsHistoryStore'

/**
 * Each connect/disconnect of a cluster bumps its generation; a connect only writes its result
 * while it is still the latest one. Without this, an older attempt that failed late (its socket
 * torn down by the newer attempt) flipped a cluster that had just connected back to "error".
 */
const connectGeneration = new Map<string, number>()
const connectsInFlight = new Map<string, Promise<void>>()

function bumpGeneration(clusterId: string): number {
  const next = (connectGeneration.get(clusterId) ?? 0) + 1
  connectGeneration.set(clusterId, next)
  return next
}

/**
 * Connect a cluster. Concurrent calls for the same cluster (cluster view, tab switch, resume,
 * "Test connection") share one attempt instead of racing each other.
 */
export function connectCluster(clusterId: string, source: KubeconfigSource, contextName: string): Promise<void> {
  const pending = connectsInFlight.get(clusterId)
  if (pending) return pending
  const generation = bumpGeneration(clusterId)
  const attempt = runConnect(clusterId, source, contextName, () => connectGeneration.get(clusterId) === generation)
    .finally(() => {
      if (connectsInFlight.get(clusterId) === attempt) connectsInFlight.delete(clusterId)
    })
  connectsInFlight.set(clusterId, attempt)
  return attempt
}

async function runConnect(
  clusterId: string,
  source: KubeconfigSource,
  contextName: string,
  isCurrent: () => boolean
): Promise<void> {
  const { setClusterStatus, setClusterConnected } = useClusterStore.getState()
  setClusterStatus(clusterId, 'connecting')
  try {
    const result = await window.api.cluster.connect({ clusterId, source, contextName })
    if (!isCurrent()) return
    if (result.ok) {
      const namespacesRes = await window.api.cluster.listNamespaces({ clusterId })
      if (!isCurrent()) return
      setClusterConnected(clusterId, result.serverVersion, namespacesRes.namespaces, result.endpoint)
      const connected = useClusterStore.getState().clusters.find((c) => c.id === clusterId)
      const configured = mergeClusterSettings(connected?.settings).namespaces.defaultNamespace.trim()
      if (!configured) {
        useClusterStore.getState().setSelectedNamespace(clusterId, 'ALL')
      } else if (!connected?.selectedNamespace?.trim()) {
        useClusterStore.getState().setSelectedNamespace(clusterId, configured)
      }
      const cluster = useClusterStore.getState().clusters.find((c) => c.id === clusterId)
      const manualUrl =
        cluster?.prometheusUrl?.trim() || cluster?.settings?.metrics?.endpointUrl?.trim() || undefined
      const promStatus = await window.api.prometheus.discover({ clusterId, manualUrl })
      if (!isCurrent()) return
      queryClient.setQueryData(['prometheus-status', clusterId], promStatus)
    } else {
      setClusterStatus(clusterId, 'error', result.error)
    }
  } catch (err) {
    if (!isCurrent()) return
    setClusterStatus(clusterId, 'error', err instanceof Error ? err.message : String(err))
  }
}

function clearClusterMetricsHistory(clusterId: string): void {
  const podStore = usePodMetricsHistoryStore.getState()
  const nodeStore = useNodeMetricsHistoryStore.getState()
  const nextPods = new Map(podStore.historyByPod)
  const nextPodOrder = podStore.accessOrder.filter((key) => {
    if (!key.startsWith(`${clusterId}:`)) return true
    nextPods.delete(key)
    return false
  })
  usePodMetricsHistoryStore.setState({ historyByPod: nextPods, accessOrder: nextPodOrder })

  const nextNodes = new Map(nodeStore.historyByNode)
  const nextNodeOrder = nodeStore.accessOrder.filter((key) => {
    if (!key.startsWith(`${clusterId}:`)) return true
    nextNodes.delete(key)
    return false
  })
  useNodeMetricsHistoryStore.setState({ historyByNode: nextNodes, accessOrder: nextNodeOrder })
}

export async function disconnectCluster(clusterId: string): Promise<void> {
  bumpGeneration(clusterId)
  connectsInFlight.delete(clusterId)
  cancelClusterQueries(queryClient, clusterId)
  clearClusterMetricsHistory(clusterId)
  await window.api.cluster.disconnect({ clusterId })
  useClusterStore.setState((state) => ({
    clusters: state.clusters.map((c) =>
      c.id === clusterId
        ? {
            ...c,
            status: 'disconnected',
            errorMessage: undefined,
            serverVersion: undefined,
            namespaces: undefined
          }
        : c
    )
  }))
}
