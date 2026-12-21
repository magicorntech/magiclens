import { describe, expect, it } from 'vitest'
import {
  NODES_DASHBOARD_SECTIONS,
  clampNodesDashboardSpan,
  defaultNodesDashboardPrefs,
  normalizeNodesDashboardPrefs,
  type NodesDashboardPrefs
} from './nodesDashboard'

describe('normalizeNodesDashboardPrefs', () => {
  it('gives every widget a slot, a visibility and a span', () => {
    const prefs = normalizeNodesDashboardPrefs()
    expect([...prefs.order].sort()).toEqual([...NODES_DASHBOARD_SECTIONS].sort())
    for (const id of NODES_DASHBOARD_SECTIONS) {
      expect(typeof prefs.visible[id]).toBe('boolean')
      expect(prefs.span[id]).toBeGreaterThan(0)
    }
  })

  it('keeps a current layout exactly as the user arranged it', () => {
    const order = [...defaultNodesDashboardPrefs.order].reverse()
    const prefs = normalizeNodesDashboardPrefs({
      ...defaultNodesDashboardPrefs,
      order,
      span: { ...defaultNodesDashboardPrefs.span, podStatus: 9, table: 12 }
    })
    expect(prefs.order).toEqual(order)
    expect(prefs.span.podStatus).toBe(9)
  })

  it('snaps a stored span to an allowed width inside the widget limits', () => {
    const prefs = normalizeNodesDashboardPrefs({
      ...defaultNodesDashboardPrefs,
      span: { ...defaultNodesDashboardPrefs.span, table: 3, podStatus: 5 as never }
    })
    expect(prefs.span.table).toBe(8)
    expect([4, 6]).toContain(prefs.span.podStatus)
  })

  it('drops unknown and duplicate ids and appends missing widgets', () => {
    const prefs = normalizeNodesDashboardPrefs({
      ...defaultNodesDashboardPrefs,
      order: ['table', 'table', 'nope' as never, 'health']
    })
    expect(prefs.order.slice(0, 2)).toEqual(['table', 'health'])
    expect(prefs.order).toHaveLength(NODES_DASHBOARD_SECTIONS.length)
  })

  it('moves a v5 layout to the widget grid but keeps the show/hide choices', () => {
    const v5 = {
      layoutVersion: 5,
      order: ['table', 'events', 'versions', 'roles', 'summary', 'health', 'resources', 'quickInsights', 'topConsumers', 'capacity'],
      visible: { events: false, capacity: true, resources: true },
      width: { versions: 'full' }
    } as unknown as Partial<NodesDashboardPrefs>
    const prefs = normalizeNodesDashboardPrefs(v5)
    expect(prefs.order).toEqual(defaultNodesDashboardPrefs.order)
    expect(prefs.visible.events).toBe(false)
    expect(prefs.visible.capacity).toBe(true)
    expect(prefs.visible.nodeMap).toBe(true)
    expect(prefs.span).toEqual(defaultNodesDashboardPrefs.span)
  })

  it('hides the widgets split out of Resource usage when the user had hidden it', () => {
    const prefs = normalizeNodesDashboardPrefs({
      layoutVersion: 5,
      visible: { resources: false }
    } as unknown as Partial<NodesDashboardPrefs>)
    expect(prefs.visible.resources).toBe(false)
    for (const id of ['nodeMap', 'history', 'utilization', 'podStatus'] as const) expect(prefs.visible[id]).toBe(false)
  })

  it('keeps the legacy width field in step with the span', () => {
    const prefs = normalizeNodesDashboardPrefs({
      ...defaultNodesDashboardPrefs,
      span: { ...defaultNodesDashboardPrefs.span, events: 12, summary: 4 }
    })
    expect(prefs.width.events).toBe('full')
    expect(prefs.width.summary).toBe('half')
  })
})

describe('clampNodesDashboardSpan', () => {
  it('rounds to the nearest allowed width', () => {
    expect(clampNodesDashboardSpan('podStatus', 7)).toBe(6)
    expect(clampNodesDashboardSpan('podStatus', 11)).toBe(12)
    expect(clampNodesDashboardSpan('health', 3)).toBe(6)
  })
})
