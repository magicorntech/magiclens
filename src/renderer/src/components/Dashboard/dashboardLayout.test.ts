import { describe, expect, it } from 'vitest'
import { clampSpan, defaultDashboardLayout, isDefaultLayout, layoutActions, normalizeDashboardLayout } from './dashboardLayout'

const DEFS = [
  { id: 'a', span: 12, min: 6, max: 12 },
  { id: 'b', span: 8, min: 4, max: 12 },
  { id: 'c', span: 4, min: 3, max: 8, visible: false }
] as const

describe('dashboardLayout', () => {
  it('builds the default layout from the widget list', () => {
    const l = defaultDashboardLayout(DEFS, 1)
    expect(l.order).toEqual(['a', 'b', 'c'])
    expect(l.visible).toEqual({ a: true, b: true, c: false })
    expect(l.span).toEqual({ a: 12, b: 8, c: 4 })
  })

  it('snaps spans to allowed steps inside each widget limit', () => {
    expect(clampSpan({ min: 3, max: 8 }, 12)).toBe(8)
    expect(clampSpan({ min: 6, max: 12 }, 5)).toBe(6)
    expect(clampSpan({ min: 3, max: 12 }, 7)).toBe(6)
  })

  it('keeps a stored layout, drops unknown ids and appends new widgets', () => {
    const l = normalizeDashboardLayout(DEFS, 1, {
      version: 1,
      order: ['b', 'zzz', 'b', 'a'],
      visible: { a: false },
      span: { b: 3 }
    })
    expect(l.order).toEqual(['b', 'a', 'c'])
    expect(l.visible.a).toBe(false)
    expect(l.span.b).toBe(4)
  })

  it('resets order and widths from an older version but keeps show/hide choices', () => {
    const l = normalizeDashboardLayout(DEFS, 2, { version: 1, order: ['c', 'b', 'a'], visible: { b: false }, span: { a: 6 } })
    expect(l.order).toEqual(['a', 'b', 'c'])
    expect(l.span.a).toBe(12)
    expect(l.visible.b).toBe(false)
  })

  it('edits the layout through the shared actions', () => {
    let saved = defaultDashboardLayout(DEFS, 1)
    const act = () => layoutActions(DEFS, saved, (next) => (saved = next))
    act().reorder(['b', 'a'])
    expect(saved.order).toEqual(['b', 'a', 'c'])
    act().show('c')
    expect(saved.order[0]).toBe('c')
    expect(saved.visible.c).toBe(true)
    act().resize('b', 12)
    expect(saved.span.b).toBe(12)
    expect(isDefaultLayout(DEFS, saved)).toBe(false)
    act().reset()
    expect(isDefaultLayout(DEFS, saved)).toBe(true)
  })
})
