import { describe, expect, it } from 'vitest'
import type { TopologyApplication, TopologyGraphResponse, TopologyNode } from '@shared/types/topology'
import { countByHealth, filterApplications, summarizeApplications } from './topologyAppsModel'

function node(kind: TopologyNode['kind'], name: string, extra: Partial<TopologyNode> = {}): TopologyNode {
  return { id: `${kind}:${name}`, kind, name, namespace: 'shop', status: 'healthy', ...extra }
}

function app(name: string, nodes: TopologyNode[], extra: Partial<TopologyApplication> = {}): TopologyApplication {
  return {
    id: `shop/${name}`,
    name,
    namespace: 'shop',
    health: 'healthy',
    replicaSummary: '',
    errorCount: 0,
    resourceIds: nodes.map((n) => n.id),
    ...extra
  }
}

describe('summarizeApplications', () => {
  const deploy = node('Deployment', 'web', { replicasReady: 2, replicasDesired: 3 })
  const pod = node('Pod', 'web-1', { status: 'error', healthDetail: 'CrashLoopBackOff' })
  const svc = node('Service', 'web', { ports: ['80→8080/TCP'] })
  const ing = node('Ingress', 'web', { ports: ['80/HTTP', '443/HTTPS'] })
  const cm = node('ConfigMap', 'loose')
  const lonePod = node('Pod', 'job-1')
  const graph: TopologyGraphResponse = {
    nodes: [deploy, pod, svc, ing, cm, lonePod],
    edges: [],
    applications: [
      app('shop-ungrouped', [cm]),
      app('job', [lonePod]),
      app('web', [svc, pod, deploy, ing], { health: 'error', errorCount: 1 })
    ]
  }
  const [web, job, loose] = summarizeApplications(graph)

  it('puts failing apps first and unlabelled resources last', () => {
    expect([web.app.name, job.app.name, loose.app.name]).toEqual(['web', 'job', 'shop-ungrouped'])
    expect(loose.ungrouped).toBe(true)
    expect(web.ungrouped).toBe(false)
  })

  it('orders composition from traffic to config', () => {
    expect(web.composition.map((c) => c.kind)).toEqual(['Ingress', 'Service', 'Deployment', 'Pod'])
  })

  it('takes replicas from workloads, or from pods when there are none', () => {
    expect(web.replicas).toEqual({ ready: 2, desired: 3, source: 'workloads' })
    expect(job.replicas).toEqual({ ready: 1, desired: 1, source: 'pods' })
    expect(loose.replicas).toBeNull()
  })

  it('prefers Ingress ports as entry points', () => {
    expect(web.entryPorts).toEqual(['80/HTTP', '443/HTTPS'])
  })

  it('lists failing resources with their reason', () => {
    expect(web.problems).toEqual([
      { id: pod.id, kind: 'Pod', name: 'web-1', status: 'error', detail: 'CrashLoopBackOff' }
    ])
  })

  it('filters by health and by search, including problem names', () => {
    const all = summarizeApplications(graph)
    expect(countByHealth(all)).toEqual({ healthy: 2, degraded: 0, error: 1, unknown: 0 })
    expect(filterApplications(all, '', 'error').map((a) => a.app.name)).toEqual(['web'])
    expect(filterApplications(all, 'web-1', 'all').map((a) => a.app.name)).toEqual(['web'])
  })
})
