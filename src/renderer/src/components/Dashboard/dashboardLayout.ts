import { useCallback, useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** Widths a widget can take on the 12-column dashboard grid (same steps as the Nodes page). */
export const DASHBOARD_SPANS = [3, 4, 6, 8, 9, 12] as const

export interface DashboardWidgetDef<Id extends string = string> {
  id: Id
  /** Default width in columns out of 12. */
  span: number
  min: number
  max: number
  /** Shown by default (true when omitted). */
  visible?: boolean
}

export interface DashboardLayout {
  /** Bumped by the page when its default layout changes enough to replace a stored one. */
  version: number
  order: string[]
  visible: Record<string, boolean>
  span: Record<string, number>
}

/** Nearest allowed span inside the widget's limits. */
export function clampSpan(def: Pick<DashboardWidgetDef, 'min' | 'max'>, value: number): number {
  const allowed = DASHBOARD_SPANS.filter((s) => s >= def.min && s <= def.max)
  if (!allowed.length) return def.max
  return allowed.reduce<number>((best, s) => (Math.abs(s - value) < Math.abs(best - value) ? s : best), allowed[0])
}

export function defaultDashboardLayout(defs: readonly DashboardWidgetDef[], version: number): DashboardLayout {
  return {
    version,
    order: defs.map((d) => d.id),
    visible: Object.fromEntries(defs.map((d) => [d.id, d.visible !== false])),
    span: Object.fromEntries(defs.map((d) => [d.id, clampSpan(d, d.span)]))
  }
}

/**
 * A stored layout made safe for the current widget set: unknown and duplicate ids dropped, new
 * widgets appended, spans snapped into each widget's limits. A layout from an older `version`
 * takes the new default order and widths but keeps the user's show/hide choices.
 */
export function normalizeDashboardLayout(
  defs: readonly DashboardWidgetDef[],
  version: number,
  stored?: Partial<DashboardLayout>
): DashboardLayout {
  const base = defaultDashboardLayout(defs, version)
  if (!stored) return base
  const known = new Map(defs.map((d) => [d.id, d]))
  const stale = (stored.version ?? 0) !== version
  const source = stale || !stored.order?.length ? base.order : stored.order
  const order = source.filter((id, i, all) => known.has(id) && all.indexOf(id) === i)
  for (const id of base.order) if (!order.includes(id)) order.push(id)
  const visible = { ...base.visible }
  for (const id of order) {
    const v = stored.visible?.[id]
    if (typeof v === 'boolean') visible[id] = v
  }
  const span = { ...base.span }
  if (!stale) {
    for (const id of order) {
      const v = stored.span?.[id]
      if (typeof v === 'number') span[id] = clampSpan(known.get(id)!, v)
    }
  }
  return { version, order, visible, span }
}

interface DashboardLayoutStore {
  layouts: Record<string, DashboardLayout>
  setLayout: (pageId: string, layout: DashboardLayout) => void
}

/** Layouts of the dashboard pages that keep theirs on this machine (Nodes keeps its in settings). */
export const useDashboardLayoutStore = create<DashboardLayoutStore>()(
  persist(
    (set) => ({
      layouts: {},
      setLayout: (pageId, layout) => set((s) => ({ layouts: { ...s.layouts, [pageId]: layout } }))
    }),
    { name: 'magiclens-dashboard-layouts', version: 1 }
  )
)

export interface DashboardLayoutApi {
  layout: DashboardLayout
  isDefault: boolean
  reorder: (visibleIds: string[]) => void
  resize: (id: string, span: number) => void
  hide: (id: string) => void
  show: (id: string) => void
  reset: () => void
}

/** Pure layout edits shared by every dashboard page, whatever stores the result. */
export function layoutActions(
  defs: readonly DashboardWidgetDef[],
  layout: DashboardLayout,
  save: (next: DashboardLayout) => void
): Omit<DashboardLayoutApi, 'layout' | 'isDefault'> {
  const byId = new Map(defs.map((d) => [d.id, d]))
  return {
    reorder: (visibleIds) =>
      save({ ...layout, order: [...visibleIds, ...layout.order.filter((id) => !visibleIds.includes(id))] }),
    resize: (id, span) => {
      const def = byId.get(id)
      if (def) save({ ...layout, span: { ...layout.span, [id]: clampSpan(def, span) } })
    },
    hide: (id) => save({ ...layout, visible: { ...layout.visible, [id]: false } }),
    // A widget brought back lands at the top, where the user is looking, not at its old slot.
    show: (id) => save({ ...layout, order: [id, ...layout.order.filter((x) => x !== id)], visible: { ...layout.visible, [id]: true } }),
    reset: () => save(defaultDashboardLayout(defs, layout.version))
  }
}

export function isDefaultLayout(defs: readonly DashboardWidgetDef[], layout: DashboardLayout): boolean {
  const base = defaultDashboardLayout(defs, layout.version)
  return (
    layout.order.join('|') === base.order.join('|') &&
    base.order.every((id) => layout.span[id] === base.span[id] && layout.visible[id] === base.visible[id])
  )
}

/** Layout for a dashboard page stored on this machine under `pageId`. */
export function useDashboardLayout(pageId: string, defs: readonly DashboardWidgetDef[], version: number): DashboardLayoutApi {
  const stored = useDashboardLayoutStore((s) => s.layouts[pageId])
  const setLayout = useDashboardLayoutStore((s) => s.setLayout)
  const layout = useMemo(() => normalizeDashboardLayout(defs, version, stored), [defs, version, stored])
  const save = useCallback((next: DashboardLayout) => setLayout(pageId, next), [pageId, setLayout])
  return useMemo(
    () => ({ layout, isDefault: isDefaultLayout(defs, layout), ...layoutActions(defs, layout, save) }),
    [defs, layout, save]
  )
}
