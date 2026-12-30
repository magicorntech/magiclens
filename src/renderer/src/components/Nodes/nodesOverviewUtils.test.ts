import { describe, expect, it } from 'vitest'
import type { ClusterMetricsSummary, NodeMetricEntry } from '@shared/types/metrics'
import type { ResourceListItem } from '@shared/types/resource'
import { HOT_PERCENT, isHot } from './nodeThresholds'
import {
  aggregatePodStatsByNode,
  buildQuickInsights,
  clusterHealthTone,
  heightForKey,
  problemPods,
  resolveList,
  resolveSummary,
  topPodNodes,
  topRestartNodes
} from './nodesOverviewUtils'

function node(name: string, created: string | null, status = 'Ready'): ResourceListItem {
  return { id: name, name, namespace: '', ageTimestamp: created, statusText: status, statusColor: '', columns: {} }
}

function pod(name: string, nodeName: string, restarts: string, status = 'Running'): ResourceListItem {
  return { id: name, name, namespace: 'default', ageTimestamp: null, statusText: status, statusColor: '', columns: { node: nodeName, restarts } }
}

function metric(name: string, cpuUsed: number, cpuCap: number): NodeMetricEntry {
  return {
    name,
    cpuUsageCores: cpuUsed,
    cpuAllocatableCores: cpuCap,
    cpuCapacityCores: cpuCap,
    memoryUsageBytes: 1024 ** 3,
    memoryAllocatableBytes: 8 * 1024 ** 3,
    memoryCapacityBytes: 8 * 1024 ** 3
  } as NodeMetricEntry
}

const summary = { notReadyNodes: 0, failedPods: 0, pendingPods: 0 } as ClusterMetricsSummary

describe('node thresholds', () => {
  it('uses one hot limit', () => {
    expect(HOT_PERCENT).toBe(85)
    expect(isHot(84.9)).toBe(false)
    expect(isHot(85)).toBe(true)
    expect(isHot(undefined)).toBe(false)
    expect(isHot(Number.NaN)).toBe(false)
  })
})

describe('clusterHealthTone', () => {
  it('ranks not-ready nodes and failed pods above pending pods', () => {
    expect(clusterHealthTone(summary)).toBe('success')
    expect(clusterHealthTone({ ...summary, pendingPods: 2 })).toBe('warning')
    expect(clusterHealthTone({ ...summary, pendingPods: 2, failedPods: 1 })).toBe('danger')
    expect(clusterHealthTone({ ...summary, notReadyNodes: 1 })).toBe('danger')
  })
})

describe('resolveSummary', () => {
  const idle = { isLoading: false, isError: false }
  it('is ready only with a real summary', () => {
    expect(resolveSummary({ ...idle, data: summary })).toEqual({ status: 'ready', summary })
  })
  it('turns an { error } answer into an error, not a summary', () => {
    expect(resolveSummary({ ...idle, data: { error: 'forbidden' } })).toEqual({ status: 'error', message: 'forbidden' })
  })
  it('reports a thrown query error', () => {
    expect(resolveSummary({ isLoading: false, isError: true, error: new Error('boom') })).toEqual({ status: 'error', message: 'boom' })
  })
  it('loads only while the query is fetching; a switched-off query is idle', () => {
    expect(resolveSummary({ isLoading: true, isError: false })).toEqual({ status: 'loading' })
    expect(resolveSummary(idle)).toEqual({ status: 'idle' })
  })
})

describe('resolveList', () => {
  it('never reports a loading or failed list as empty and ready', () => {
    expect(resolveList({ isLoading: true }).state).toBe('loading')
    expect(resolveList({ isLoading: false }).state).toBe('unavailable')
    expect(resolveList({ isLoading: false, data: { error: 'x' } }).state).toBe('unavailable')
    expect(resolveList({ isLoading: false, data: { items: [] } })).toEqual({ state: 'ready', items: [] })
  })
})

describe('pod helpers', () => {
  const pods = [pod('a', 'n1', '2'), pod('b', 'n1', '1'), pod('c', 'n2', '0', 'CrashLoopBackOff'), pod('d', '-', '9')]
  const stats = aggregatePodStatsByNode(pods)
  it('counts pods and restarts per node and skips unscheduled pods', () => {
    expect(stats.get('n1')).toEqual({ podCount: 2, restartCount: 3 })
    expect(stats.has('-')).toBe(false)
  })
  it('ranks by count and carries the raw amount, with no words in it', () => {
    expect(topPodNodes(stats)).toEqual([
      { name: 'n1', value: '2', amount: 2, targetNode: 'n1' },
      { name: 'n2', value: '1', amount: 1, targetNode: 'n2' }
    ])
    expect(topRestartNodes(stats).map((e) => e.name)).toEqual(['n1'])
  })
  it('finds problem pods by status', () => {
    expect(problemPods(pods).map((p) => p.name)).toEqual(['c'])
  })
})

describe('buildQuickInsights', () => {
  const nodes = [node('old', '2024-01-01T00:00:00Z'), node('new', '2026-06-01T00:00:00Z'), node('down', null, 'NotReady')]
  it('names the latest-created node newest and the earliest oldest', () => {
    const insights = buildQuickInsights(nodes, [], undefined)
    expect(insights.find((i) => i.id === 'newest')?.node).toBe('new')
    expect(insights.find((i) => i.id === 'oldest')?.node).toBe('old')
  })
  it('warns on usage from the shared hot limit', () => {
    const at = (percent: number) => buildQuickInsights([], [metric('n', percent / 10, 10)], undefined)[0]
    expect(at(HOT_PERCENT - 5).tone).toBe('default')
    expect(at(HOT_PERCENT).tone).toBe('warning')
  })
  it('lists not-ready nodes', () => {
    const notReady = buildQuickInsights(nodes, [], undefined).find((i) => i.id === 'notReady')
    expect(notReady).toMatchObject({ count: 1, names: ['down'], tone: 'danger', targetNode: 'down' })
  })
  it('leaves restarts out while the pod list is unknown, and reports none once it is known', () => {
    expect(buildQuickInsights(nodes, [], undefined).some((i) => i.id === 'restarts')).toBe(false)
    expect(buildQuickInsights(nodes, [], new Map()).find((i) => i.id === 'restarts')).toMatchObject({ count: 0, tone: 'success' })
    const stats = aggregatePodStatsByNode([pod('a', 'old', '4')])
    expect(buildQuickInsights(nodes, [], stats).find((i) => i.id === 'restarts')).toMatchObject({ node: 'old', count: 4, tone: 'warning' })
  })
})

describe('heightForKey', () => {
  const limits = { min: 200, max: 900, step: 48 }
  it('steps, pages and jumps inside the limits', () => {
    expect(heightForKey('ArrowDown', 400, limits)).toBe(448)
    expect(heightForKey('ArrowUp', 220, limits)).toBe(200)
    expect(heightForKey('PageDown', 800, limits)).toBe(900)
    expect(heightForKey('Home', 400, limits)).toBe(200)
    expect(heightForKey('End', 400, limits)).toBe(900)
  })
  it('ignores other keys', () => {
    expect(heightForKey('Enter', 400, limits)).toBeNull()
  })
})
