import { startTransition, useEffect, useState } from 'react'
import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import type { ResourceKind } from '@shared/resourceKinds'
import { isNamespaceScoped } from '@shared/resourceKinds'
import type { DynamicResourceItem } from '@shared/types/discovery'
import type { ResourceListItem } from '@shared/types/resource'
import type { ResourceWatchEventPayload, ResourceWatchStatus, ResourceWatchTarget } from '@shared/types/resourceWatch'
import { listNamespaceParam } from '@shared/namespaceSelection'
import { refreshNamespaces } from './useNamespaces'

type WatchableItem = ResourceListItem | DynamicResourceItem

let sessionCounter = 0
function nextSessionId(): string {
  sessionCounter += 1
  return `watch-${Date.now()}-${sessionCounter}-${Math.random().toString(36).slice(2, 7)}`
}

/** Merges a batch of ADDED/MODIFIED/DELETED changes directly into the cached `{ items }` list —
 * never triggers a full relist. Upserts/deletes are applied by id, last-write-wins per batch. */
function applyChanges(prev: unknown, changes: ResourceWatchEventPayload['changes']): { items: WatchableItem[] } {
  const prevItems =
    prev && typeof prev === 'object' && prev !== null && 'items' in (prev as Record<string, unknown>)
      ? ((prev as { items: WatchableItem[] }).items ?? [])
      : []
  const byId = new Map(prevItems.map((item) => [item.id, item]))
  for (const change of changes) {
    if (change.op === 'upsert') byId.set(change.item.id, change.item)
    else byId.delete(change.id)
  }
  return { items: [...byId.values()] }
}

type StatusListener = (status: ResourceWatchStatus) => void

interface SharedWatch {
  status: ResourceWatchStatus
  listeners: Set<StatusListener>
  /** Every list cache this watch patches, with how many screens hold it. */
  queryKeys: Map<string, { queryKey: QueryKey; holders: number }>
  teardown: () => void
}

/**
 * One watch session per list, shared by every screen that shows it.
 *
 * The main process keeps a single watch per cluster/namespace/kind and silently stops the older
 * session when a second one starts for the same list. With one session per screen (Nodes overview
 * + node drawer both watching Pods, a split view, an overview page next to a table), the first
 * screen kept reporting "live" while nothing watched its list any more, so its data froze until
 * the app was reloaded. Screens now join the existing session; the last one out stops it.
 *
 * Keyed like main (cluster, API namespace, kind), not by list cache: a "default,kube-system"
 * selection lists ALL namespaces and filters on read, so it shares the ALL watch and both caches
 * receive its changes.
 */
const sharedWatches = new Map<string, SharedWatch>()

/** Mirrors main's buildTargetKey: one entry per watch the main process keeps apart. */
function sharedWatchKey(clusterId: string, namespace: string, target: ResourceWatchTarget): string {
  return target.type === 'builtin'
    ? JSON.stringify([clusterId, namespace, 'builtin', target.kind])
    : JSON.stringify([clusterId, namespace, 'dynamic', target.apiVersion, target.kind])
}

function startSharedWatch(
  queryClient: QueryClient,
  clusterId: string,
  namespace: string,
  target: ResourceWatchTarget
): SharedWatch {
  let stopped = false
  const sessionId = nextSessionId()
  const shared: SharedWatch = { status: 'connecting', listeners: new Set(), queryKeys: new Map(), teardown: () => {} }
  const setStatus = (status: ResourceWatchStatus): void => {
    shared.status = status
    for (const listener of shared.listeners) listener(status)
  }

  // Coalesce IPC watch batches onto one animation frame so a chatty cluster
  // cannot rebuild the full resource Map dozens of times per second (main
  // already batches; this keeps the renderer off the critical path too).
  let pending: ResourceWatchEventPayload['changes'] = []
  let rafId = 0
  let needsNamespaceRefresh = false

  const flushPending = (): void => {
    rafId = 0
    if (stopped || pending.length === 0) return
    const changes = pending
    pending = []
    const refreshNs = needsNamespaceRefresh
    needsNamespaceRefresh = false
    startTransition(() => {
      for (const { queryKey } of shared.queryKeys.values()) {
        queryClient.setQueryData(queryKey, (prev: unknown) => applyChanges(prev, changes))
      }
    })
    if (refreshNs) void refreshNamespaces(queryClient, clusterId)
  }

  const unsubEvent = window.api.resource.watch.onEvent((payload) => {
    if (payload.sessionId !== sessionId || stopped) return
    pending.push(...payload.changes)
    if (target.type === 'builtin' && target.kind === 'Namespaces' && payload.changes.length > 0) {
      needsNamespaceRefresh = true
    }
    if (!rafId) rafId = requestAnimationFrame(flushPending)
  })

  const unsubStatus = window.api.resource.watch.onStatus((payload) => {
    if (payload.sessionId !== sessionId || stopped) return
    setStatus(payload.status)
  })

  window.api.resource.watch
    .start({ sessionId, clusterId, namespace, target })
    .then((res) => {
      if (stopped) return
      if ('error' in res) setStatus('fallback-polling')
    })
    .catch(() => {
      if (!stopped) setStatus('fallback-polling')
    })

  shared.teardown = () => {
    stopped = true
    if (rafId) cancelAnimationFrame(rafId)
    pending = []
    unsubEvent()
    unsubStatus()
    void window.api.resource.watch.stop({ sessionId })
  }
  return shared
}

/** Joins (or starts) the shared watch for one list; returns the release function. */
export function acquireResourceWatch(
  queryClient: QueryClient,
  queryKey: QueryKey,
  clusterId: string,
  namespace: string,
  target: ResourceWatchTarget,
  onStatus: StatusListener
): () => void {
  const key = sharedWatchKey(clusterId, namespace, target)
  let shared = sharedWatches.get(key)
  if (!shared) {
    shared = startSharedWatch(queryClient, clusterId, namespace, target)
    sharedWatches.set(key, shared)
  }
  const entry = shared
  const cacheKey = JSON.stringify(queryKey)
  const held = entry.queryKeys.get(cacheKey)
  if (held) held.holders += 1
  else entry.queryKeys.set(cacheKey, { queryKey, holders: 1 })
  entry.listeners.add(onStatus)
  onStatus(entry.status)

  let released = false
  return () => {
    if (released) return
    released = true
    entry.listeners.delete(onStatus)
    const holder = entry.queryKeys.get(cacheKey)
    if (holder && --holder.holders <= 0) entry.queryKeys.delete(cacheKey)
    if (entry.listeners.size > 0) return
    if (sharedWatches.get(key) === entry) sharedWatches.delete(key)
    entry.teardown()
  }
}

function useWatchSession(
  queryClient: QueryClient,
  queryKey: QueryKey,
  clusterId: string | null,
  namespace: string,
  target: ResourceWatchTarget | null,
  enabled: boolean
): ResourceWatchStatus {
  const [status, setStatus] = useState<ResourceWatchStatus>('disconnected')

  useEffect(() => {
    if (!clusterId || !target || !enabled) {
      setStatus('disconnected')
      return
    }
    return acquireResourceWatch(queryClient, queryKey, clusterId, namespace, target, setStatus)
    // Target/queryKey are rebuilt from these same primitives on every render, so this is safe to omit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clusterId, namespace, JSON.stringify(target), JSON.stringify(queryKey), enabled, queryClient])

  return status
}

/** Live watch for a built-in resource kind (Pods, Deployments, Services, ...). Patches the same
 * `['resource-list', clusterId, namespaceSelection, kind]` query cache used by `useResourceList`. */
export function useBuiltinResourceWatch(
  clusterId: string | null,
  namespaceSelection: string,
  kind: ResourceKind | null,
  enabled: boolean
): ResourceWatchStatus {
  const queryClient = useQueryClient()
  const kindNeedsNamespace = !!kind && isNamespaceScoped(kind)
  const apiNamespace = kindNeedsNamespace ? listNamespaceParam(namespaceSelection) : 'ALL'
  const queryKeyNamespace = kindNeedsNamespace ? namespaceSelection : 'ALL'
  const target: ResourceWatchTarget | null = kind ? { type: 'builtin', kind } : null
  return useWatchSession(
    queryClient,
    ['resource-list', clusterId, queryKeyNamespace, kind],
    clusterId,
    apiNamespace ?? 'ALL',
    target,
    enabled && apiNamespace !== null
  )
}

/** Live watch for a CRD/custom/operator resource kind, addressed by GVK. Patches the same
 * `['dynamic-resource-list', ...]` query cache used by `useDynamicResourceList`. */
export function useDynamicResourceWatch(
  clusterId: string | null,
  namespaceSelection: string,
  apiVersion: string | null,
  kind: string | null,
  plural: string | null,
  namespaced: boolean,
  enabled: boolean
): ResourceWatchStatus {
  const queryClient = useQueryClient()
  const apiNamespace = namespaced ? listNamespaceParam(namespaceSelection) : 'ALL'
  const target: ResourceWatchTarget | null =
    apiVersion && kind && plural ? { type: 'dynamic', apiVersion, kind, plural, namespaced } : null
  return useWatchSession(
    queryClient,
    ['dynamic-resource-list', clusterId, apiVersion, kind, namespaced, namespaceSelection],
    clusterId,
    apiNamespace ?? 'ALL',
    target,
    enabled && apiNamespace !== null
  )
}
