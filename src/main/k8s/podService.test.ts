import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClusterClients } from './clusterManager'
import { namespacePodUsageFromPrometheus } from './metricsService'
import { getNamespacePodMetrics } from './podService'

vi.mock('./metricsService', () => ({
  namespacePodUsageFromPrometheus: vi.fn(async () => null),
  podUsageFromPrometheus: vi.fn(async () => null)
}))

const fromPrometheus = vi.mocked(namespacePodUsageFromPrometheus)

/** What @kubernetes/client-node's metrics client throws: the HTTP status in `code`. */
function apiError(code: number, message: string): Error {
  return Object.assign(new Error(message), { code })
}

const FORBIDDEN = apiError(403, 'pods.metrics.k8s.io is forbidden: cannot list resource "pods" at the cluster scope')
/** A request that never got an answer: the client reports it as a 500 of its own. */
const DROPPED = apiError(500, 'Error occurred in metrics request: socket hang up')
const NO_METRICS_API = apiError(404, 'the server could not find the requested resource')

function usage(name: string, namespace?: string): unknown {
  return { metadata: { name, namespace }, containers: [{ name: 'app', usage: { cpu: '250m', memory: '64Mi' } }] }
}

/**
 * A cluster of `namespaces`, one pod in each. `clusterWide` answers the request for all pods:
 * a call that returns nothing answers with the pods, one that throws is the failure under test.
 */
function cluster(namespaces: string[], clusterWide: () => void = () => undefined) {
  const requests: string[] = []
  const getPodMetrics = vi.fn(async (namespace?: string) => {
    requests.push(namespace ?? '*')
    if (namespace) return { items: [usage(`${namespace}-pod`)] }
    clusterWide()
    return { items: namespaces.map((ns) => usage(`${ns}-pod`, ns)) }
  })
  const listNamespace = vi.fn(async () => ({ items: namespaces.map((name) => ({ metadata: { name } })) }))
  const clients = { metrics: { getPodMetrics }, core: { listNamespace } } as unknown as ClusterClients
  return { clients, requests, listNamespace }
}

/** The strategy that worked last is kept per cluster id, so every test has a cluster of its own. */
let clusterNumber = 0
const newClusterId = (): string => `cluster-${(clusterNumber += 1)}`

const TEN_SECONDS = 10_000

describe('pod usage for all namespaces', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-30T08:00:00Z'))
    fromPrometheus.mockReset()
    fromPrometheus.mockResolvedValue(null)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('is one request for the whole cluster', async () => {
    const id = newClusterId()
    const { clients, requests, listNamespace } = cluster(['shop', 'billing'])

    const first = await getNamespacePodMetrics(clients, id, 'ALL')
    await getNamespacePodMetrics(clients, id, 'ALL')

    expect(first).toEqual({
      metricsAvailable: true,
      pods: [
        { podName: 'shop-pod', namespace: 'shop', cpuUsageCores: 0.25, memoryUsageBytes: 64 * 1024 * 1024 },
        { podName: 'billing-pod', namespace: 'billing', cpuUsageCores: 0.25, memoryUsageBytes: 64 * 1024 * 1024 }
      ]
    })
    expect(requests).toEqual(['*', '*'])
    expect(listNamespace).not.toHaveBeenCalled()
  })

  // Seen on a cluster of 193 namespaces: one request without an answer, then 5,211 requests in
  // seven minutes, because every failure was taken for a refusal and answered namespace by namespace.
  it('stays one request after a request that failed without being refused', async () => {
    const id = newClusterId()
    let failing = false
    const { clients, requests, listNamespace } = cluster(['shop', 'billing', 'search'], () => {
      if (failing) throw DROPPED
    })
    await getNamespacePodMetrics(clients, id, 'ALL')

    // The poll fails as a poll: the table keeps the usage it has and asks again.
    failing = true
    await expect(getNamespacePodMetrics(clients, id, 'ALL')).rejects.toBe(DROPPED)
    failing = false
    const afterwards = await getNamespacePodMetrics(clients, id, 'ALL')

    expect(afterwards.pods).toHaveLength(3)
    expect(requests).toEqual(['*', '*', '*'])
    expect(listNamespace).not.toHaveBeenCalled()
    expect(fromPrometheus).not.toHaveBeenCalled()
  })

  it('asks namespace by namespace where the cluster-wide request is forbidden', async () => {
    const id = newClusterId()
    const { clients, requests, listNamespace } = cluster(['shop', 'billing'], () => {
      throw FORBIDDEN
    })

    const first = await getNamespacePodMetrics(clients, id, 'ALL')
    await getNamespacePodMetrics(clients, id, 'ALL')

    expect(first.metricsAvailable).toBe(true)
    expect(first.pods.map((pod) => `${pod.namespace}/${pod.podName}`)).toEqual(['shop/shop-pod', 'billing/billing-pod'])
    // The refusal is remembered: the second poll does not ask for the whole cluster again.
    expect(requests).toEqual(['*', 'shop', 'billing', 'shop', 'billing'])
    expect(listNamespace).toHaveBeenCalledTimes(2)
  })

  // Each poll used to renew the five minutes, so an open table never went back to the one request.
  it('tries the one request again five minutes after it was refused, however often the table polls', async () => {
    const id = newClusterId()
    let forbidden = true
    const { clients, requests } = cluster(['shop', 'billing'], () => {
      if (forbidden) throw FORBIDDEN
    })

    for (let elapsed = 0; elapsed <= 6 * 60_000; elapsed += TEN_SECONDS) {
      // The permission is granted meanwhile.
      if (elapsed === 4 * 60_000) forbidden = false
      await getNamespacePodMetrics(clients, id, 'ALL')
      vi.advanceTimersByTime(TEN_SECONDS)
    }

    const clusterWideAt = requests.flatMap((request, index) => (request === '*' ? [index] : []))
    // The refusal, 31 polls of two namespaces (0 s to 300 s), then the whole cluster again at
    // 310 s, and it stays there.
    expect(clusterWideAt[0]).toBe(0)
    expect(clusterWideAt[1]).toBe(1 + 31 * 2)
    expect(requests.slice(clusterWideAt[1])).toEqual(Array(requests.length - clusterWideAt[1]).fill('*'))
  })

  it('goes to Prometheus, not to every namespace, where there is no metrics API', async () => {
    const id = newClusterId()
    const { clients, requests, listNamespace } = cluster(['shop', 'billing'], () => {
      throw NO_METRICS_API
    })
    fromPrometheus.mockResolvedValue([{ podName: 'shop-pod', namespace: 'shop', cpuUsageCores: 0.1, memoryUsageBytes: 1024 }])

    const result = await getNamespacePodMetrics(clients, id, 'ALL')

    expect(result).toEqual({
      metricsAvailable: true,
      pods: [{ podName: 'shop-pod', namespace: 'shop', cpuUsageCores: 0.1, memoryUsageBytes: 1024 }]
    })
    expect(requests).toEqual(['*'])
    expect(listNamespace).not.toHaveBeenCalled()
  })

  it('reports no usage, without asking every namespace, where nothing serves it', async () => {
    const id = newClusterId()
    const { clients, requests, listNamespace } = cluster(['shop', 'billing'], () => {
      throw NO_METRICS_API
    })

    expect(await getNamespacePodMetrics(clients, id, 'ALL')).toEqual({ metricsAvailable: false, pods: [] })
    // Remembered for a minute, then asked once more.
    await getNamespacePodMetrics(clients, id, 'ALL')
    vi.advanceTimersByTime(61_000)
    await getNamespacePodMetrics(clients, id, 'ALL')

    expect(requests).toEqual(['*', '*'])
    expect(listNamespace).not.toHaveBeenCalled()
  })
})
