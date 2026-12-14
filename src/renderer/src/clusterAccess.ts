import { useClusterStore } from './stores/clusterStore'
import { connectCluster, disconnectCluster } from './clusterConnect'

let switchInFlight: Promise<void> | null = null
let pendingCluster: { clusterId: string; force: boolean } | null = null

/**
 * (Re)connect the active cluster's API, serialized so rapid tab switches collapse into one
 * connect for the cluster the user ended up on.
 *
 * Pass `{ force: true }` after sleep/wake so stale "connected" sessions are rebuilt.
 */
export async function ensureClusterAccess(
  clusterId: string,
  options?: { force?: boolean }
): Promise<void> {
  pendingCluster = { clusterId, force: options?.force === true }
  if (!switchInFlight) switchInFlight = drainClusterAccessQueue()
  await switchInFlight
}

async function drainClusterAccessQueue(): Promise<void> {
  try {
    while (pendingCluster) {
      const target = pendingCluster
      pendingCluster = null
      await runEnsureAccess(target.clusterId, target.force)
    }
  } finally {
    switchInFlight = null
    if (pendingCluster) switchInFlight = drainClusterAccessQueue()
  }
}

async function runEnsureAccess(clusterId: string, force: boolean): Promise<void> {
  if (useClusterStore.getState().activeClusterId !== clusterId) return
  const cluster = useClusterStore.getState().clusters.find((c) => c.id === clusterId)
  if (!cluster) return
  if (!force && cluster.status === 'connected') return

  // Only a forced reconnect (sleep/wake) tears down a live or in-progress session. Otherwise a
  // connect already under way (started by the cluster view, say) is joined, not restarted —
  // restarting it is what used to kill its request mid-flight.
  if (force && (cluster.status === 'connecting' || cluster.status === 'connected')) {
    await disconnectCluster(clusterId)
  }

  if (useClusterStore.getState().activeClusterId !== clusterId) return
  // Transient failures (a tunnel still dialing upstream, a reset socket) are retried in the main
  // process before a result comes back, so a failure here is real and shown as-is — retrying
  // again from the renderer only flashed the error screen between attempts.
  await connectCluster(cluster.id, cluster.source, cluster.contextName)
}
