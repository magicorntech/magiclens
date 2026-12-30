import type { KubernetesObject, KubernetesListObject } from '@kubernetes/client-node'
import { makeInformer } from '@kubernetes/client-node'
import type { Informer, ObjectCache } from '@kubernetes/client-node'
import type { WebContents } from 'electron'
import { IPC } from '@shared/ipc-contract'
import type { DynamicResourceItem } from '@shared/types/discovery'
import type { ResourceListItem } from '@shared/types/resource'
import type {
  ResourceWatchOp,
  ResourceWatchStartRequest,
  ResourceWatchStartResponse,
  ResourceWatchStatus,
  ResourceWatchTarget
} from '@shared/types/resourceWatch'
import type { ClusterClients } from './clusterManager'
import { clusterManager } from './clusterManager'
import { buildWatchPath, resourceRegistry } from './resourceRegistry'
import { listDynamicResourcesRaw, toDynamicItem } from './dynamicResourceService'

type WatchItem = ResourceListItem | DynamicResourceItem

const FLUSH_INTERVAL_MS = 200
const MAX_RETRIES = 5
const MAX_PENDING_OPS = 4_000
const MAX_FLUSH_BATCH = 800
const NO_RETRY_STATUS_CODES = new Set([401, 403, 404])
/** A reconnect counts as recovered (retries reset, status back to live) once it has held this long. */
const STABLE_AFTER_MS = 30_000

function backoffDelay(retryCount: number): number {
  return Math.min(1000 * 2 ** (retryCount - 1), 30_000)
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function statusCodeOf(err: unknown): number | undefined {
  if (err && typeof err === 'object') {
    const anyErr = err as { statusCode?: number; code?: number }
    return anyErr.statusCode ?? anyErr.code
  }
  return undefined
}

export function buildTargetKey(clusterId: string, namespace: string, target: ResourceWatchTarget): string {
  return target.type === 'builtin'
    ? `${clusterId}::${namespace}::builtin::${target.kind}`
    : `${clusterId}::${namespace}::dynamic::${target.apiVersion}::${target.kind}`
}

/** Same cluster/kind/namespace already has a watch: stop that session instead of opening a second one. */
export function priorWatchSessionId(existing: string | undefined, next: string): string | null {
  if (existing && existing !== next) return existing
  return null
}

function buildDynamicWatchPath(
  apiVersion: string,
  plural: string,
  namespaced: boolean,
  namespace: string | 'ALL'
): string {
  const base = apiVersion.includes('/') ? `/apis/${apiVersion}` : `/api/${apiVersion}`
  if (!namespaced || namespace === 'ALL') return `${base}/${plural}`
  return `${base}/namespaces/${encodeURIComponent(namespace)}/${plural}`
}

interface ResolvedTarget {
  path: string
  listPromiseFn: () => Promise<KubernetesListObject<KubernetesObject>>
  toItem: (obj: KubernetesObject) => WatchItem
}

async function resolveTarget(
  clients: ClusterClients,
  namespace: string | 'ALL',
  target: ResourceWatchTarget
): Promise<ResolvedTarget> {
  if (target.type === 'builtin') {
    const config = resourceRegistry[target.kind]
    if (!config) throw new Error(`Unknown resource kind: ${target.kind}`)
    return {
      path: buildWatchPath(config.gvk, namespace),
      listPromiseFn: () => config.listRaw(clients, namespace) as Promise<KubernetesListObject<KubernetesObject>>,
      toItem: config.toItem as ResolvedTarget['toItem']
    }
  }

  return {
    path: buildDynamicWatchPath(target.apiVersion, target.plural, target.namespaced, namespace),
    listPromiseFn: () =>
      listDynamicResourcesRaw(clients, target.apiVersion, target.kind, target.namespaced, namespace),
    toItem: toDynamicItem as ResolvedTarget['toItem']
  }
}

interface WatchSession {
  informer: Informer<KubernetesObject> & ObjectCache<KubernetesObject>
  sender: WebContents
  senderId: number
  clusterId: string
  targetKey: string
  pending: Map<string, ResourceWatchOp>
  flushTimer: NodeJS.Timeout | null
  retryTimer: NodeJS.Timeout | null
  stableTimer: NodeJS.Timeout | null
  retryCount: number
  stopped: boolean
  /** The first list has been sent in full and announced (`synced`). */
  synced: boolean
  lastStatus: ResourceWatchStatus
}

class ResourceWatchManager {
  private sessions = new Map<string, WatchSession>()
  private targetKeyToSessionId = new Map<string, string>()

  async start(req: ResourceWatchStartRequest, sender: WebContents): Promise<ResourceWatchStartResponse> {
    this.stop(req.sessionId)

    const targetKey = buildTargetKey(req.clusterId, req.namespace, req.target)
    const priorSessionId = priorWatchSessionId(this.targetKeyToSessionId.get(targetKey), req.sessionId)
    if (priorSessionId) this.stop(priorSessionId)

    let clients = clusterManager.get(req.clusterId)
    if (!clients) {
      return { error: 'CLUSTER_NOT_CONNECTED' }
    }

    let resolved: ResolvedTarget
    try {
      resolved = await resolveTarget(clients, req.namespace, req.target)
    } catch (err) {
      return { error: errorMessage(err) }
    }

    // start() also resolves when its list failed (the failure goes to 'error'), and not every list
    // carries a resource version (Events): only the list call itself says that it was read.
    let listed = false
    const informer = makeInformer(clients.kc, resolved.path, async () => {
      const list = await resolved.listPromiseFn()
      listed = true
      return list
    })

    const session: WatchSession = {
      informer,
      sender,
      senderId: sender.id,
      clusterId: req.clusterId,
      targetKey,
      pending: new Map(),
      flushTimer: null,
      retryTimer: null,
      stableTimer: null,
      retryCount: 0,
      stopped: false,
      synced: false,
      lastStatus: 'connecting'
    }
    this.sessions.set(req.sessionId, session)
    this.targetKeyToSessionId.set(targetKey, req.sessionId)

    const toItem = resolved.toItem
    const onUpsert = (obj: KubernetesObject): void => {
      if (session.pending.size >= MAX_PENDING_OPS) {
        this.flush(req.sessionId)
      }
      const item = toItem(obj)
      session.pending.set(item.id, { op: 'upsert', item })
      this.scheduleFlush(req.sessionId)
    }
    const onDelete = (obj: KubernetesObject): void => {
      if (session.pending.size >= MAX_PENDING_OPS) {
        this.flush(req.sessionId)
      }
      const item = toItem(obj)
      session.pending.set(item.id, { op: 'delete', id: item.id })
      this.scheduleFlush(req.sessionId)
    }

    informer.on('add', onUpsert)
    informer.on('update', onUpsert)
    informer.on('delete', onDelete)
    const clearStableTimer = (): void => {
      if (session.stableTimer) clearTimeout(session.stableTimer)
      session.stableTimer = null
    }

    // client-node emits 'connect' when it *begins* a (re)connect, before the list and watch have
    // succeeded. Treating that as success reset the retry count on every attempt, so a watch that
    // kept failing flipped live/reconnecting forever, never fell back to polling, and the screen's
    // polling timer kept restarting: the list froze. A first connect is live at once; a reconnect
    // only once it has held without a new error.
    informer.on('connect', () => {
      if (session.stopped) return
      if (session.retryCount === 0) {
        this.setStatus(req.sessionId, 'live')
        return
      }
      clearStableTimer()
      session.stableTimer = setTimeout(() => {
        session.stableTimer = null
        if (session.stopped) return
        session.retryCount = 0
        this.setStatus(req.sessionId, 'live')
      }, STABLE_AFTER_MS)
    })

    const retry = (err: unknown): void => {
      if (session.stopped) return
      clearStableTimer()
      const code = statusCodeOf(err)
      const message = errorMessage(err)
      if (code !== undefined && NO_RETRY_STATUS_CODES.has(code)) {
        this.setStatus(req.sessionId, 'fallback-polling', message)
        return
      }
      session.retryCount += 1
      // Past the retry budget the screen polls, but the watch keeps trying (at the longest backoff)
      // so a VPN or network outage longer than a minute still ends with live updates again.
      this.setStatus(req.sessionId, session.retryCount > MAX_RETRIES ? 'fallback-polling' : 'reconnecting', message)
      if (session.retryTimer) clearTimeout(session.retryTimer)
      session.retryTimer = setTimeout(() => {
        session.retryTimer = null
        if (session.stopped) return
        // A failed start (e.g. the exec credential plugin erroring) is just another failed attempt.
        informer.start().then(announceSynced).catch(retry)
      }, backoffDelay(session.retryCount))
    }
    informer.on('error', retry)

    // By the time start() resolves the list's objects have been queued as adds: they go out first.
    const announceSynced = (): void => {
      if (session.stopped || session.synced || !listed) return
      session.synced = true
      this.flush(req.sessionId, true)
    }

    this.setStatus(req.sessionId, 'connecting')
    informer.start().then(announceSynced).catch(retry)

    return { ok: true }
  }

  stop(sessionId: string): void {
    const session = this.sessions.get(sessionId)
    if (!session) return
    session.stopped = true
    if (session.flushTimer) clearTimeout(session.flushTimer)
    if (session.retryTimer) clearTimeout(session.retryTimer)
    if (session.stableTimer) clearTimeout(session.stableTimer)
    void session.informer.stop().catch(() => {})
    this.sessions.delete(sessionId)
    if (this.targetKeyToSessionId.get(session.targetKey) === sessionId) {
      this.targetKeyToSessionId.delete(session.targetKey)
    }
  }

  stopAllForSender(senderId: number): void {
    for (const sessionId of [...this.sessions.keys()]) {
      if (this.sessions.get(sessionId)?.senderId === senderId) this.stop(sessionId)
    }
  }

  stopAllForCluster(clusterId: string): void {
    for (const sessionId of [...this.sessions.keys()]) {
      if (this.sessions.get(sessionId)?.clusterId === clusterId) this.stop(sessionId)
    }
  }

  /** Active informer sessions — used by local diagnostics reports. */
  sessionCount(): number {
    return this.sessions.size
  }

  private scheduleFlush(sessionId: string): void {
    const session = this.sessions.get(sessionId)
    if (!session || session.flushTimer) return
    session.flushTimer = setTimeout(() => this.flush(sessionId), FLUSH_INTERVAL_MS)
  }

  /**
   * Sends the queued changes. `synced` sends all of them at once, in batches, and marks the last:
   * the receiver must have the whole first list before it drops what the list did not hold.
   */
  private flush(sessionId: string, synced = false): void {
    const session = this.sessions.get(sessionId)
    if (!session) return
    if (session.flushTimer) {
      clearTimeout(session.flushTimer)
      session.flushTimer = null
    }
    if (session.pending.size === 0 && !synced) return

    // Cap IPC payload size so a busy cluster can't structured-clone thousands of
    // items onto the main + renderer threads in one tick (M1/M2 freeze pattern).
    const all = [...session.pending.values()]
    session.pending.clear()
    if (!synced && all.length > MAX_FLUSH_BATCH) {
      for (const op of all.slice(MAX_FLUSH_BATCH)) {
        const id = op.op === 'upsert' ? op.item.id : op.id
        session.pending.set(id, op)
      }
      this.scheduleFlush(sessionId)
    }
    if (session.sender.isDestroyed()) return

    if (!synced) {
      session.sender.send(IPC.RESOURCE_WATCH_EVENT, { sessionId, changes: all.slice(0, MAX_FLUSH_BATCH) })
      return
    }
    for (let from = 0; from === 0 || from < all.length; from += MAX_FLUSH_BATCH) {
      const last = from + MAX_FLUSH_BATCH >= all.length
      session.sender.send(IPC.RESOURCE_WATCH_EVENT, {
        sessionId,
        changes: all.slice(from, from + MAX_FLUSH_BATCH),
        ...(last ? { synced: true } : {})
      })
    }
  }

  private setStatus(sessionId: string, status: ResourceWatchStatus, error?: string): void {
    const session = this.sessions.get(sessionId)
    if (!session) return
    if (session.lastStatus === status) return
    session.lastStatus = status
    if (!session.sender.isDestroyed()) {
      session.sender.send(IPC.RESOURCE_WATCH_STATUS, { sessionId, status, error })
    }
  }
}

export const resourceWatchManager = new ResourceWatchManager()
