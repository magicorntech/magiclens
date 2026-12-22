import { detectCloudProvider, type CloudProviderId } from '@shared/cloudProvider'

/** A provider group on the Clusters page; 'other' holds clusters no provider rule recognises. */
export type ClusterGroupId = CloudProviderId | 'other'

/** Fixed display order: the big three clouds, the other managed clouds, OpenShift, then whatever is left. */
export const CLUSTER_GROUP_ORDER: readonly ClusterGroupId[] = [
  'aws',
  'azure',
  'gcp',
  'alibaba',
  'huawei',
  'ovh',
  'openshift',
  'other'
]

interface GroupableCluster {
  customName: string
  contextName: string
  endpoint?: string
}

export function clusterGroupOf(cluster: GroupableCluster): ClusterGroupId {
  // Same inputs the cluster avatar uses, so a row's group always matches its logo.
  return detectCloudProvider(cluster.endpoint, cluster.contextName, cluster.customName) ?? 'other'
}

export interface ClusterGroup<T> {
  id: ClusterGroupId
  clusters: T[]
}

/** Split an already-sorted list into provider groups, keeping order inside each; empty groups are left out. */
export function groupClustersByProvider<T extends GroupableCluster>(clusters: readonly T[]): ClusterGroup<T>[] {
  const buckets = new Map<ClusterGroupId, T[]>()
  for (const cluster of clusters) {
    const id = clusterGroupOf(cluster)
    const bucket = buckets.get(id)
    if (bucket) bucket.push(cluster)
    else buckets.set(id, [cluster])
  }
  return CLUSTER_GROUP_ORDER.filter((id) => buckets.has(id)).map((id) => ({ id, clusters: buckets.get(id)! }))
}
