import type { TopologyEdge, TopologyGraphResponse, TopologyNode } from '@shared/types/topology'

/** What the graph view shows. Persisted per user. */
export interface TopologyViewOptions {
  /** ReplicaSets as their own cards. Off: a Deployment links straight to its pods. */
  replicaSets: boolean
  /** ReplicaSets scaled to zero that a Deployment keeps as rollout history. Only with replicaSets. */
  oldRevisions: boolean
  configMaps: boolean
}

export const DEFAULT_TOPOLOGY_VIEW: TopologyViewOptions = {
  replicaSets: false,
  oldRevisions: false,
  configMaps: true
}

export interface PreparedTopology {
  nodes: TopologyNode[]
  edges: TopologyEdge[]
  /** Counts of what the current options hide, for the toolbar. */
  hidden: { replicaSets: number; oldRevisions: number; configMaps: number }
}

/** A ReplicaSet a Deployment keeps for rollbacks: scaled to zero and running no pods. */
function isOldRevision(node: TopologyNode, ownedPods: Map<string, number>): boolean {
  return (
    node.kind === 'ReplicaSet' &&
    (node.replicasDesired ?? 0) === 0 &&
    (node.replicasReady ?? 0) === 0 &&
    (ownedPods.get(node.id) ?? 0) === 0
  )
}

/**
 * Health for workloads the API reports without one (ReplicaSets): ready replicas decide.
 * Returns the same object when nothing changes, so React can skip re-rendering the card.
 */
export function withReplicaHealth(node: TopologyNode): TopologyNode {
  if (node.status !== 'unknown' || node.replicasDesired === undefined) return node
  const ready = node.replicasReady ?? 0
  const desired = node.replicasDesired
  const status = desired === 0 || ready >= desired ? 'healthy' : ready === 0 ? 'error' : 'degraded'
  return { ...node, status }
}

/**
 * Narrow the map to one application: its own resources plus anything one edge away
 * (the pods a Service selects, the ConfigMap a pod mounts, the external host it calls).
 */
export function scopeTopology(prepared: PreparedTopology, ids: readonly string[]): PreparedTopology {
  const own = new Set(ids)
  const keep = new Set<string>()
  for (const n of prepared.nodes) if (own.has(n.id)) keep.add(n.id)
  for (const e of prepared.edges) {
    if (own.has(e.source)) keep.add(e.target)
    if (own.has(e.target)) keep.add(e.source)
  }
  return {
    nodes: prepared.nodes.filter((n) => keep.has(n.id)),
    edges: prepared.edges.filter((e) => keep.has(e.source) && keep.has(e.target)),
    hidden: prepared.hidden
  }
}

export function prepareTopologyGraph(
  graph: TopologyGraphResponse,
  options: TopologyViewOptions
): PreparedTopology {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const ownedPods = new Map<string, number>()
  const rsOwner = new Map<string, string>()
  for (const e of graph.edges) {
    if (e.relation !== 'owns') continue
    const source = byId.get(e.source)
    const target = byId.get(e.target)
    if (source?.kind === 'ReplicaSet' && target?.kind === 'Pod') {
      ownedPods.set(source.id, (ownedPods.get(source.id) ?? 0) + 1)
    }
    if (source?.kind === 'Deployment' && target?.kind === 'ReplicaSet') rsOwner.set(target.id, source.id)
  }

  const hidden = { replicaSets: 0, oldRevisions: 0, configMaps: 0 }
  const removed = new Set<string>()
  /** ReplicaSet id → Deployment id, for ReplicaSets folded into their Deployment. */
  const folded = new Map<string, string>()

  for (const node of graph.nodes) {
    if (node.kind === 'ConfigMap' && !options.configMaps) {
      hidden.configMaps++
      removed.add(node.id)
      continue
    }
    if (node.kind !== 'ReplicaSet') continue
    const owner = rsOwner.get(node.id)
    if (isOldRevision(node, ownedPods) && owner) {
      if (!options.replicaSets || !options.oldRevisions) {
        hidden.oldRevisions++
        removed.add(node.id)
      }
      continue
    }
    if (!options.replicaSets && owner) {
      hidden.replicaSets++
      removed.add(node.id)
      folded.set(node.id, owner)
    }
  }

  const edges: TopologyEdge[] = []
  const seen = new Set<string>()
  for (const e of graph.edges) {
    let source = e.source
    // Deployment → ReplicaSet → Pod becomes Deployment → Pod.
    if (folded.has(source) && e.relation === 'owns') source = folded.get(source)!
    if (removed.has(source) || removed.has(e.target)) continue
    const key = `${source}->${e.target}:${e.relation}`
    if (seen.has(key)) continue
    seen.add(key)
    edges.push(source === e.source ? e : { ...e, id: `${e.id}~folded`, source })
  }

  return { nodes: graph.nodes.filter((n) => !removed.has(n.id)).map(withReplicaHealth), edges, hidden }
}

/** The node plus everything upstream and downstream of it: the path to highlight. */
export function connectedNodeIds(edges: TopologyEdge[], start: string): Set<string> {
  const out = new Map<string, string[]>()
  const into = new Map<string, string[]>()
  for (const e of edges) {
    out.set(e.source, [...(out.get(e.source) ?? []), e.target])
    into.set(e.target, [...(into.get(e.target) ?? []), e.source])
  }
  const seen = new Set<string>([start])
  // Walk downstream and upstream separately, so a pod's siblings are not pulled in via its owner.
  for (const links of [out, into]) {
    const visited = new Set<string>([start])
    const queue = [start]
    while (queue.length) {
      const id = queue.shift()!
      for (const next of links.get(id) ?? []) {
        if (visited.has(next)) continue
        visited.add(next)
        seen.add(next)
        queue.push(next)
      }
    }
  }
  return seen
}
