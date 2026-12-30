// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrometheusQueryData } from '@shared/types/prometheus'

const queryRange = vi.fn()

vi.mock('./prometheusService', () => ({
  ensurePrometheusDiscovered: vi.fn(async () => ({ available: true })),
  prometheusQuery: vi.fn(),
  prometheusQueryRange: (req: { query: string }) => queryRange(req)
}))

import { getNodeMetricsRange } from './metricsProviderService'

const NODE = 'gke-pool-0-abcd'
const REQUEST = { clusterId: 'c1', nodeName: NODE, range: { type: 'preset', preset: '30m' } } as const

function matrix(...values: number[]): { available: true; data: PrometheusQueryData } {
  return {
    available: true,
    data: {
      resultType: 'matrix',
      result: values.length ? [{ metric: {}, values: values.map((value, i) => [1000 + i * 60, String(value)]) }] : []
    } as PrometheusQueryData
  }
}

/** Answers each range query by the first pattern its text matches; anything else is empty. */
function answer(byQuery: [RegExp, number[]][]): void {
  queryRange.mockImplementation(async ({ query }: { query: string }) => {
    const hit = byQuery.find(([pattern]) => pattern.test(query))
    return matrix(...(hit ? hit[1] : []))
  })
}

const queries = (): string[] => queryRange.mock.calls.map(([req]) => (req as { query: string }).query)
const values = (series: { points: { value: number }[] }[] | undefined): number[] =>
  (series?.[0]?.points ?? []).map((point) => point.value)

describe('a node’s usage over time', () => {
  // Braces: a function returned from the hook would be run as its cleanup.
  beforeEach(() => {
    queryRange.mockReset()
  })

  it('draws the node’s own usage from node-exporter and does not ask for the pod total', async () => {
    answer([
      [/node_cpu_seconds_total/, [2.5, 2.6]],
      [/node_memory_Active_anon_bytes/, [20e9, 21e9]],
      [/container_cpu_usage_seconds_total|container_memory_working_set_bytes/, [0.6, 0.7]]
    ])

    const res = await getNodeMetricsRange(REQUEST)

    expect(values(res.cpu)).toEqual([2.5, 2.6])
    expect(values(res.memory)).toEqual([20e9, 21e9])
    expect(res.nodeUsageScope).toEqual({ cpu: 'node', memory: 'node' })
    expect(queries().some((query) => /container_cpu_usage_seconds_total|container_memory_working_set_bytes/.test(query))).toBe(false)
  })

  it('counts busy CPU and the working set, for this node only', async () => {
    answer([])
    await getNodeMetricsRange(REQUEST)

    const cpu = queries().find((query) => query.includes('node_cpu_seconds_total'))
    const memory = queries().find((query) => query.includes('node_memory_Active_anon_bytes'))
    expect(cpu).toContain('mode!~"idle|iowait|steal"')
    expect(cpu).toContain('[2m]')
    expect(cpu).toContain(`node_uname_info{nodename="${NODE}"}`)
    expect(memory).toContain('node_memory_Active_anon_bytes + node_memory_Inactive_anon_bytes + node_memory_Active_file_bytes')
    expect(memory).toContain(`node_uname_info{nodename="${NODE}"}`)
  })

  it('falls back to the pods on the node, and says so, when node-exporter has nothing', async () => {
    answer([
      [/container_cpu_usage_seconds_total/, [0.6, 0.7]],
      [/container_memory_working_set_bytes/, [15e9, 16e9]]
    ])

    const res = await getNodeMetricsRange(REQUEST)

    expect(values(res.cpu)).toEqual([0.6, 0.7])
    expect(values(res.memory)).toEqual([15e9, 16e9])
    expect(res.nodeUsageScope).toEqual({ cpu: 'pods', memory: 'pods' })
  })

  it('decides CPU and memory separately', async () => {
    answer([
      [/node_cpu_seconds_total/, [2.5, 2.6]],
      [/container_memory_working_set_bytes/, [15e9, 16e9]]
    ])

    const res = await getNodeMetricsRange(REQUEST)

    expect(res.nodeUsageScope).toEqual({ cpu: 'node', memory: 'pods' })
    expect(queries().some((query) => query.includes('container_cpu_usage_seconds_total'))).toBe(false)
  })

  it('names no scope when neither source has a point', async () => {
    answer([[/container_network_receive_bytes_total/, [10, 20]]])

    const res = await getNodeMetricsRange(REQUEST)

    expect(res.historicalAvailable).toBe(true)
    expect(res.cpu).toEqual([])
    expect(res.nodeUsageScope).toBeUndefined()
  })

  it('falls back when the node-exporter query fails', async () => {
    queryRange.mockImplementation(async ({ query }: { query: string }) => {
      if (/node_cpu_seconds_total/.test(query)) return { available: true, error: 'bad_data' }
      if (/container_cpu_usage_seconds_total/.test(query)) return matrix(0.6, 0.7)
      return matrix()
    })

    const res = await getNodeMetricsRange(REQUEST)

    expect(values(res.cpu)).toEqual([0.6, 0.7])
    expect(res.nodeUsageScope).toEqual({ cpu: 'pods', memory: undefined })
  })
})
