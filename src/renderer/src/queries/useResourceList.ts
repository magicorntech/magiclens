import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ResourceKind } from '@shared/resourceKinds'
import { isNamespaceScoped } from '@shared/resourceKinds'
import type { ResourceListResponse } from '@shared/types/resource'
import type { ResourceWatchStatus } from '@shared/types/resourceWatch'
import {
  filterItemsByNamespaceSelection,
  isNoNamespaceSelection,
  listNamespaceParam
} from '@shared/namespaceSelection'
import { resourceListRefetchInterval, useWatchFallbackPollInterval } from '../stores/useLiveRefetchInterval'
import { useClusterConnected } from './useClusterConnected'
import { useBuiltinResourceWatch } from './useResourceWatch'

const POLLING_FALLBACK_STATUSES: ResourceWatchStatus[] = ['fallback-polling', 'error', 'disconnected']

export function useResourceList(
  clusterId: string | null,
  namespaceSelection: string,
  kind: ResourceKind | null,
  isActiveTab: boolean
) {
  const isConnected = useClusterConnected(clusterId)
  const kindNeedsNamespace = !!kind && isNamespaceScoped(kind)
  const noNamespace = isNoNamespaceSelection(namespaceSelection)
  const apiNamespace = kindNeedsNamespace ? listNamespaceParam(namespaceSelection) : 'ALL'
  const canFetch = !!kind && (!kindNeedsNamespace || (!noNamespace && apiNamespace !== null))

  const queryKeyNamespace = kindNeedsNamespace ? namespaceSelection : 'ALL'

  const watchStatus = useBuiltinResourceWatch(
    clusterId,
    queryKeyNamespace,
    kind,
    isActiveTab && isConnected && canFetch
  )

  const wantsPolling = POLLING_FALLBACK_STATUSES.includes(watchStatus) || watchStatus === 'reconnecting'
  const fallbackPollInterval = useWatchFallbackPollInterval(isActiveTab)
  const basePollInterval = wantsPolling ? fallbackPollInterval : false

  const query = useQuery({
    queryKey: ['resource-list', clusterId, queryKeyNamespace, kind],
    queryFn: () =>
      window.api.resource.list({
        clusterId: clusterId as string,
        namespace: (apiNamespace ?? 'ALL') as string,
        kind: kind as ResourceKind
      }),
    enabled: isConnected && !!clusterId && canFetch,
    refetchInterval: (q) => resourceListRefetchInterval(q.state.data, basePollInterval, fallbackPollInterval !== false)
  })

  const data = useMemo((): ResourceListResponse | undefined => {
    if (kindNeedsNamespace && noNamespace) return { items: [] }
    if (!query.data) return undefined
    if ('error' in query.data) return query.data
    // Cluster-scoped kinds (Nodes, PVs, …) must ignore the sidebar namespace picker.
    if (!kindNeedsNamespace) return query.data
    return {
      items: filterItemsByNamespaceSelection(query.data.items, namespaceSelection)
    }
  }, [query.data, namespaceSelection, kindNeedsNamespace, noNamespace])

  return withListFields(query, data, watchStatus)
}

/**
 * React Query re-renders a component only for the result fields it reads. Spreading the result
 * (`{ ...query }`) reads every field, so each poll's fetch start and finish (`isFetching`,
 * `dataUpdatedAt`) re-rendered every list consumer even when the items were unchanged. This view
 * forwards each read to the query result instead, so callers subscribe to what they use.
 */
function withListFields<Q extends object>(
  query: Q,
  data: ResourceListResponse | undefined,
  watchStatus: ResourceWatchStatus
): Omit<Q, 'data'> & { data: ResourceListResponse | undefined; watchStatus: ResourceWatchStatus } {
  return new Proxy(query, {
    get: (target, key) => {
      if (key === 'data') return data
      if (key === 'watchStatus') return watchStatus
      return Reflect.get(target, key)
    }
  }) as unknown as Omit<Q, 'data'> & { data: ResourceListResponse | undefined; watchStatus: ResourceWatchStatus }
}
