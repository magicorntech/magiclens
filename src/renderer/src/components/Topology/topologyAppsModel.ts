import type {
  TopologyApplication,
  TopologyGraphResponse,
  TopologyHealth,
  TopologyNode,
  TopologyNodeKind
} from '@shared/types/topology'

/** Order the composition chips read in: traffic enters at the left, config sits at the end. */
export const APP_KIND_ORDER: TopologyNodeKind[] = [
  'Ingress',
  'Service',
  'Deployment',
  'StatefulSet',
  'Pod',
  'ConfigMap',
  'External'
]

const HEALTH_RANK: Record<TopologyHealth, number> = { error: 0, degraded: 1, unknown: 2, healthy: 3 }

export interface AppProblem {
  id: string
  kind: TopologyNodeKind
  name: string
  status: TopologyHealth
  detail?: string
}

export interface AppSummary {
  app: TopologyApplication
  /** The bucket the service fills for resources without an app label. */
  ungrouped: boolean
  /** Ready / desired across Deployments and StatefulSets; falls back to pods when there are none. */
  replicas: { ready: number; desired: number; source: 'workloads' | 'pods' } | null
  composition: { kind: TopologyNodeKind; count: number }[]
  /** Ports that take traffic: the Ingress ports when there is one, otherwise the Service ports. */
  entryPorts: string[]
  problems: AppProblem[]
  resourceCount: number
}

function isUngrouped(app: TopologyApplication): boolean {
  return app.name === `${app.namespace}-ungrouped`
}

export function summarizeApplication(app: TopologyApplication, byId: Map<string, TopologyNode>): AppSummary {
  const nodes = app.resourceIds.map((id) => byId.get(id)).filter((n): n is TopologyNode => Boolean(n))

  const counts = new Map<TopologyNodeKind, number>()
  for (const n of nodes) counts.set(n.kind, (counts.get(n.kind) ?? 0) + 1)
  const composition = APP_KIND_ORDER.filter((k) => counts.has(k)).map((kind) => ({
    kind,
    count: counts.get(kind) ?? 0
  }))

  const workloads = nodes.filter(
    (n) => (n.kind === 'Deployment' || n.kind === 'StatefulSet') && n.replicasDesired !== undefined
  )
  const pods = nodes.filter((n) => n.kind === 'Pod')
  let replicas: AppSummary['replicas'] = null
  if (workloads.length > 0) {
    replicas = {
      ready: workloads.reduce((sum, n) => sum + (n.replicasReady ?? 0), 0),
      desired: workloads.reduce((sum, n) => sum + (n.replicasDesired ?? 0), 0),
      source: 'workloads'
    }
  } else if (pods.length > 0) {
    replicas = { ready: pods.filter((n) => n.status === 'healthy').length, desired: pods.length, source: 'pods' }
  }

  const portsOf = (kind: TopologyNodeKind): string[] => [
    ...new Set(nodes.filter((n) => n.kind === kind).flatMap((n) => n.ports ?? []))
  ]
  const ingressPorts = portsOf('Ingress')
  const entryPorts = ingressPorts.length > 0 ? ingressPorts : portsOf('Service')

  const problems = nodes
    .filter((n) => n.status === 'error' || n.status === 'degraded')
    .sort((a, b) => HEALTH_RANK[a.status] - HEALTH_RANK[b.status] || a.name.localeCompare(b.name))
    .map((n) => ({ id: n.id, kind: n.kind, name: n.name, status: n.status, detail: n.healthDetail }))

  return {
    app,
    ungrouped: isUngrouped(app),
    replicas,
    composition,
    entryPorts,
    problems,
    resourceCount: nodes.length
  }
}

/** Worst health first, unlabelled resources last, then by name. */
export function summarizeApplications(graph: TopologyGraphResponse): AppSummary[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  return graph.applications
    .map((app) => summarizeApplication(app, byId))
    .sort(
      (a, b) =>
        Number(a.ungrouped) - Number(b.ungrouped) ||
        HEALTH_RANK[a.app.health] - HEALTH_RANK[b.app.health] ||
        a.app.name.localeCompare(b.app.name)
    )
}

export type AppHealthFilter = 'all' | TopologyHealth

export function countByHealth(apps: AppSummary[]): Record<TopologyHealth, number> {
  const out: Record<TopologyHealth, number> = { healthy: 0, degraded: 0, error: 0, unknown: 0 }
  for (const a of apps) out[a.app.health] += 1
  return out
}

export function filterApplications(apps: AppSummary[], query: string, health: AppHealthFilter): AppSummary[] {
  const q = query.trim().toLowerCase()
  return apps.filter((a) => {
    if (health !== 'all' && a.app.health !== health) return false
    if (!q) return true
    return (
      a.app.name.toLowerCase().includes(q) ||
      a.app.namespace.toLowerCase().includes(q) ||
      a.problems.some((p) => p.name.toLowerCase().includes(q))
    )
  })
}
