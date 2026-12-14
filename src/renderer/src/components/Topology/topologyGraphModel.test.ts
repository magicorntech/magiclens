import { describe, expect, it } from 'vitest'
import type { TopologyEdge, TopologyGraphResponse, TopologyNode } from '@shared/types/topology'
import {
  connectedNodeIds,
  DEFAULT_TOPOLOGY_VIEW,
  prepareTopologyGraph,
  scopeTopology,
  withReplicaHealth
} from './topologyGraphModel'

function node(kind: TopologyNode['kind'], name: string, extra: Partial<TopologyNode> = {}): TopologyNode {
  return { id: `${kind}:${name}`, kind, name, namespace: 'shop', status: 'healthy', ...extra }
}

function edge(source: TopologyNode, target: TopologyNode, relation: TopologyEdge['relation']): TopologyEdge {
  return { id: `${source.id}->${target.id}`, source: source.id, target: target.id, relation }
}

// Ingress → Service → Pod ← ReplicaSet (current) ← Deployment → ReplicaSet (old, 0/0); ConfigMap → Pod
const ing = node('Ingress', 'web')
const svc = node('Service', 'web')
const dep = node('Deployment', 'web', { replicasReady: 1, replicasDesired: 1 })
const rsNow = node('ReplicaSet', 'web-7d9f', { replicasReady: 1, replicasDesired: 1 })
const rsOld = node('ReplicaSet', 'web-5c4b', { replicasReady: 0, replicasDesired: 0 })
const pod = node('Pod', 'web-7d9f-abc')
const cm = node('ConfigMap', 'web-config')
const other = node('Pod', 'batch-1')

const graph: TopologyGraphResponse = {
  nodes: [ing, svc, dep, rsNow, rsOld, pod, cm, other],
  edges: [
    edge(ing, svc, 'routes'),
    edge(svc, pod, 'selects'),
    edge(dep, rsNow, 'owns'),
    edge(dep, rsOld, 'owns'),
    edge(rsNow, pod, 'owns'),
    edge(cm, pod, 'mounts')
  ],
  applications: []
}

const ids = (nodes: TopologyNode[]): string[] => nodes.map((n) => n.name)
const links = (edges: TopologyEdge[]): string[] => edges.map((e) => `${e.source}>${e.target}`)

describe('prepareTopologyGraph', () => {
  it('folds ReplicaSets into their Deployment by default', () => {
    const r = prepareTopologyGraph(graph, DEFAULT_TOPOLOGY_VIEW)
    expect(ids(r.nodes)).toEqual(['web', 'web', 'web', 'web-7d9f-abc', 'web-config', 'batch-1'])
    expect(links(r.edges)).toContain(`${dep.id}>${pod.id}`)
    expect(r.edges.some((e) => e.source.startsWith('ReplicaSet') || e.target.startsWith('ReplicaSet'))).toBe(false)
    expect(r.hidden).toEqual({ replicaSets: 1, oldRevisions: 1, configMaps: 0 })
  })

  it('shows the running ReplicaSet but keeps old revisions hidden', () => {
    const r = prepareTopologyGraph(graph, { ...DEFAULT_TOPOLOGY_VIEW, replicaSets: true })
    expect(ids(r.nodes)).toContain('web-7d9f')
    expect(ids(r.nodes)).not.toContain('web-5c4b')
    expect(r.hidden.oldRevisions).toBe(1)
  })

  it('shows old revisions only when asked', () => {
    const r = prepareTopologyGraph(graph, { replicaSets: true, oldRevisions: true, configMaps: true })
    expect(r.nodes).toHaveLength(graph.nodes.length)
    expect(r.edges).toHaveLength(graph.edges.length)
  })

  it('hides ConfigMaps and their mount edges', () => {
    const r = prepareTopologyGraph(graph, { ...DEFAULT_TOPOLOGY_VIEW, configMaps: false })
    expect(ids(r.nodes)).not.toContain('web-config')
    expect(r.edges.some((e) => e.relation === 'mounts')).toBe(false)
    expect(r.hidden.configMaps).toBe(1)
  })

  it('keeps a ReplicaSet without a Deployment owner', () => {
    const lone = node('ReplicaSet', 'manual', { replicasDesired: 0 })
    const r = prepareTopologyGraph({ ...graph, nodes: [...graph.nodes, lone] }, DEFAULT_TOPOLOGY_VIEW)
    expect(ids(r.nodes)).toContain('manual')
  })
})

describe('connectedNodeIds', () => {
  it('returns the path through a node, not its siblings', () => {
    const r = prepareTopologyGraph(graph, DEFAULT_TOPOLOGY_VIEW)
    const path = connectedNodeIds(r.edges, svc.id)
    expect([...path].sort()).toEqual([ing.id, pod.id, svc.id].sort())
  })

  it('stops on cycles', () => {
    const a = node('Service', 'a')
    const b = node('Service', 'b')
    expect(connectedNodeIds([edge(a, b, 'routes'), edge(b, a, 'routes')], a.id).size).toBe(2)
  })
})

describe('withReplicaHealth', () => {
  it('derives health from replicas when the API sends none', () => {
    const rs = (ready: number, desired: number) =>
      withReplicaHealth(node('ReplicaSet', 'x', { status: 'unknown', replicasReady: ready, replicasDesired: desired })).status
    expect(rs(2, 2)).toBe('healthy')
    expect(rs(1, 3)).toBe('degraded')
    expect(rs(0, 3)).toBe('error')
    expect(rs(0, 0)).toBe('healthy')
  })

  it('keeps a reported status and the same object', () => {
    const failing = node('Deployment', 'x', { status: 'error', replicasReady: 1, replicasDesired: 1 })
    expect(withReplicaHealth(failing)).toBe(failing)
  })
})

describe('scopeTopology', () => {
  it('keeps the app and its direct neighbours, and only edges between them', () => {
    const ing = node('Ingress', 'web')
    const svc = node('Service', 'web')
    const pod = node('Pod', 'web-1')
    const cm = node('ConfigMap', 'web')
    const other = node('Pod', 'other-1')
    const otherSvc = node('Service', 'other')
    const edges = [edge(ing, svc, 'routes'), edge(svc, pod, 'selects'), edge(cm, pod, 'mounts'), edge(cm, other, 'mounts'), edge(otherSvc, other, 'selects')]
    const scoped = scopeTopology(
      { nodes: [ing, svc, pod, cm, other, otherSvc], edges, hidden: { replicaSets: 0, oldRevisions: 0, configMaps: 0 } },
      [svc.id, pod.id]
    )
    expect(scoped.nodes.map((n) => n.id).sort()).toEqual([cm.id, ing.id, pod.id, svc.id].sort())
    expect(scoped.edges).toHaveLength(3)
  })
})
