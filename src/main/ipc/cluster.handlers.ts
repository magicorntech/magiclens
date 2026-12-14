import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-contract'
import type {
  ClusterIdRequest,
  ClusterVersionResponse,
  ConnectRequest,
  ConnectResponse,
  NamespacesResponse
} from '@shared/types/cluster'
import { clusterManager, type ClusterClients } from '../k8s/clusterManager'
import { withClusterClients } from '../k8s/withClusterClients'
import { clearDiscoveryCache } from '../k8s/discoveryService'
import { clearPrometheusCache } from '../k8s/prometheusService'
import { portForwardManager } from '../k8s/portForwardManager'
import { resourceWatchManager } from '../k8s/resourceWatchManager'
import { podLogManager } from '../k8s/podLogManager'
import { podExecManager } from '../k8s/podExecManager'
import { nodeExecManager } from '../k8s/nodeExecManager'
import { demoNamespaces, isDemoCluster } from '../k8s/demoMode'
import { classifyClusterConnectError } from '@shared/clusterConnectError'
import { whenShellEnvReady } from '../util/fixShellPath'

/**
 * Network budget for the first API call. Credentials are resolved before it (an exec plugin may
 * wait on a browser SSO login, bounded by its own timeout in kubeTransport.ts), so this only
 * measures whether the API server answers.
 */
const CONNECT_TIMEOUT_MS = 30_000

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      }
    )
  })
}

/** Pauses between version probes while a tunnel or local proxy is still coming up. */
const PROBE_RETRY_DELAYS_MS = [700, 1500, 3000]

/**
 * Local tunnels (warden, Teleport, SSM, kubectl port-forward) often reset or refuse the first
 * connections while they dial upstream. Give them a few seconds before calling it a failure.
 */
async function probeVersion(clusterId: string, clients: ClusterClients): Promise<{ gitVersion: string }> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await clients.version.getCode()
    } catch (err) {
      const kind = classifyClusterConnectError(err).kind
      const superseded = clusterManager.get(clusterId) !== clients
      if (superseded || attempt >= PROBE_RETRY_DELAYS_MS.length || (kind !== 'reset' && kind !== 'refused')) {
        throw err
      }
      await new Promise((resolve) => setTimeout(resolve, PROBE_RETRY_DELAYS_MS[attempt]))
    }
  }
}

/**
 * One connect per cluster at a time. The cluster view, the tab switcher and the resume handler
 * can all ask for the same cluster at once; a second connect used to destroy the first one's
 * transport mid-request ("socket hang up"), and the first one's failure then disconnected the
 * second — an error screen that cleared itself a moment later.
 */
const connectsInFlight = new Map<string, { key: string; promise: Promise<ConnectResponse> }>()

async function connectOnce(req: ConnectRequest): Promise<ConnectResponse> {
  let server: string | undefined
  let clients: ClusterClients | undefined
  try {
    // The login-shell environment (PATH for exec plugins, HTTPS_PROXY, AWS_PROFILE, …) is
    // loaded asynchronously at startup; a connect fired right at launch must wait for it.
    await whenShellEnvReady()
    clients = clusterManager.connect(req.clusterId, req.source, req.contextName)
    server = clients.kc.getCurrentCluster()?.server
    // Resolve credentials (runs the exec plugin once, cached for every request after it).
    await clients.kc.applyToHTTPSOptions({})
    // Only the version call decides whether the cluster is reachable. Listing namespaces needs
    // cluster-wide RBAC that many namespace-scoped users do not have — kubectl and Lens still
    // connect for them, so a 403 there must not fail the whole connection.
    const versionInfo = await withTimeout(
      probeVersion(req.clusterId, clients),
      CONNECT_TIMEOUT_MS,
      `Connection timed out after ${CONNECT_TIMEOUT_MS / 1000}s`
    )
    if (clusterManager.get(req.clusterId) !== clients) {
      // Disconnected or reconnected while this attempt was running; its result is stale.
      return { ok: false, error: 'Connection was replaced by a newer attempt.' }
    }
    void clients.core.listNamespace().catch(() => undefined)
    return { ok: true, serverVersion: versionInfo.gitVersion, endpoint: server ?? '' }
  } catch (err) {
    if (clients) clusterManager.disconnectIfCurrent(req.clusterId, clients)
    console.warn(`[cluster] connect ${req.contextName} failed:`, err)
    return { ok: false, error: classifyClusterConnectError(err, { server, platform: process.platform }).message }
  }
}

export function registerClusterHandlers(): void {
  ipcMain.handle(IPC.CLUSTER_CONNECT, (_e, req: ConnectRequest): Promise<ConnectResponse> => {
    if (isDemoCluster(req.clusterId)) {
      return Promise.resolve({ ok: true, serverVersion: 'v1.31.2-demo', endpoint: 'https://demo.magiclens.local' })
    }
    const key = `${req.contextName}\0${JSON.stringify(req.source)}`
    const pending = connectsInFlight.get(req.clusterId)
    if (pending && pending.key === key) return pending.promise
    const promise = connectOnce(req).finally(() => {
      if (connectsInFlight.get(req.clusterId)?.promise === promise) connectsInFlight.delete(req.clusterId)
    })
    connectsInFlight.set(req.clusterId, { key, promise })
    return promise
  })

  ipcMain.handle(IPC.CLUSTER_DISCONNECT, async (_e, req: ClusterIdRequest) => {
    // A connect still in flight belongs to the session being torn down; the next connect
    // must start fresh instead of joining it.
    connectsInFlight.delete(req.clusterId)
    resourceWatchManager.stopAllForCluster(req.clusterId)
    portForwardManager.stopAllForCluster(req.clusterId)
    podLogManager.stopAllForCluster(req.clusterId)
    podExecManager.stopAllForCluster(req.clusterId)
    nodeExecManager.stopAllForCluster(req.clusterId)
    clusterManager.disconnect(req.clusterId)
    clearDiscoveryCache(req.clusterId)
    clearPrometheusCache(req.clusterId)
    return { ok: true as const }
  })

  ipcMain.handle(IPC.CLUSTER_GET_VERSION, async (_e, req: ClusterIdRequest): Promise<ClusterVersionResponse | { error: string }> => {
    if (isDemoCluster(req.clusterId)) {
      return { gitVersion: 'v1.31.2-demo', platform: 'demo' }
    }
    const result = await withClusterClients(req.clusterId, async (clients) => {
      const versionInfo = await clients.version.getCode()
      return { gitVersion: versionInfo.gitVersion, platform: versionInfo.platform }
    })
    if ('error' in result) return result
    return result
  })

  ipcMain.handle(IPC.CLUSTER_LIST_NAMESPACES, async (_e, req: ClusterIdRequest): Promise<NamespacesResponse | { error: string }> => {
    if (isDemoCluster(req.clusterId)) {
      return { namespaces: demoNamespaces(req.clusterId) }
    }
    const result = await withClusterClients(req.clusterId, async (clients) => {
      const res = await clients.core.listNamespace()
      return { namespaces: res.items.map((ns) => ns.metadata?.name ?? '').filter(Boolean) }
    })
    if ('error' in result) return result
    return result
  })
}
