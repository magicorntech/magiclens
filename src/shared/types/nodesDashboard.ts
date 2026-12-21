export type NodesDashboardSectionId =
  | 'summary'
  | 'health'
  | 'resources'
  | 'nodeMap'
  | 'history'
  | 'utilization'
  | 'podStatus'
  | 'quickInsights'
  | 'topConsumers'
  | 'versions'
  | 'roles'
  | 'capacity'
  | 'table'
  | 'events'

/** Legacy two-step width, kept in step with `span` for older readers of the settings file. */
export type NodesDashboardSectionWidth = 'full' | 'half'

/** Widths a widget can take on the 12-column dashboard grid. */
export const NODES_DASHBOARD_SPANS = [3, 4, 6, 8, 9, 12] as const
export type NodesDashboardSpan = (typeof NODES_DASHBOARD_SPANS)[number]

export interface NodesDashboardPrefs {
  order: NodesDashboardSectionId[]
  visible: Record<NodesDashboardSectionId, boolean>
  /** Columns out of 12 each widget spans on a wide screen. */
  span: Record<NodesDashboardSectionId, NodesDashboardSpan>
  width: Record<NodesDashboardSectionId, NodesDashboardSectionWidth>
  /**
   * Bumped when the shipped default layout changes in a way that should override a
   * previously-persisted order (e.g. sections moved relative to the nodes table).
   * Only `order`/`span` are reset — the user's show/hide choices are kept.
   */
  layoutVersion?: number
}

/**
 * v6: the page became a drag-and-drop widget grid. "Resource usage" was one tall section
 * holding the meters and every chart; it is now four widgets (capacity, node map, usage
 * history, utilization, pod status), and Quick insights / Top consumers no longer share a panel.
 */
const CURRENT_LAYOUT_VERSION = 6
/**
 * Sections that used to live only on the (now-removed) Cluster Overview page. Forced
 * visible on the v4 migration regardless of a user's prior show/hide choice, since hiding
 * them used to just mean "I can see this on Cluster Overview instead" — that's no longer
 * true, and silently dropping the content would look like data loss.
 */
const FORCE_VISIBLE_ON_V4: NodesDashboardSectionId[] = ['summary', 'health', 'resources']
/** Widgets split out of "Resource usage" in v6: they follow its old show/hide choice. */
const SPLIT_FROM_RESOURCES: NodesDashboardSectionId[] = ['nodeMap', 'history', 'utilization', 'podStatus']

export const NODES_DASHBOARD_SECTION_LABELS: Record<NodesDashboardSectionId, string> = {
  summary: 'Workloads',
  health: 'Fleet health',
  resources: 'Capacity',
  nodeMap: 'Node map',
  history: 'Usage over time',
  utilization: 'Utilization by node',
  podStatus: 'Pod status',
  quickInsights: 'Quick insights',
  topConsumers: 'Top consumers',
  versions: 'Kubelet versions',
  roles: 'Node roles',
  capacity: 'Reserved capacity',
  table: 'Nodes table',
  events: 'Recent events'
}

export const NODES_DASHBOARD_SECTIONS: NodesDashboardSectionId[] = [
  'health',
  'resources',
  'nodeMap',
  'history',
  'utilization',
  'podStatus',
  'table',
  'topConsumers',
  'quickInsights',
  'versions',
  'roles',
  'summary',
  'events',
  'capacity'
]

/** Narrowest and widest each widget may be: below its minimum the content stops fitting. */
export const NODES_DASHBOARD_SPAN_LIMITS: Record<NodesDashboardSectionId, { min: NodesDashboardSpan; max: NodesDashboardSpan }> = {
  summary: { min: 3, max: 12 },
  health: { min: 6, max: 12 },
  resources: { min: 4, max: 12 },
  nodeMap: { min: 4, max: 12 },
  history: { min: 6, max: 12 },
  utilization: { min: 4, max: 12 },
  podStatus: { min: 3, max: 12 },
  quickInsights: { min: 4, max: 12 },
  topConsumers: { min: 3, max: 12 },
  versions: { min: 3, max: 12 },
  roles: { min: 3, max: 12 },
  capacity: { min: 4, max: 12 },
  table: { min: 8, max: 12 },
  events: { min: 6, max: 12 }
}

const DEFAULT_SPAN: Record<NodesDashboardSectionId, NodesDashboardSpan> = {
  health: 12,
  resources: 6,
  nodeMap: 6,
  history: 12,
  utilization: 8,
  podStatus: 4,
  table: 12,
  topConsumers: 6,
  quickInsights: 6,
  versions: 4,
  roles: 4,
  summary: 4,
  events: 12,
  capacity: 6
}

function widthOf(span: NodesDashboardSpan): NodesDashboardSectionWidth {
  return span >= 12 ? 'full' : 'half'
}

function widthsOf(span: Record<NodesDashboardSectionId, NodesDashboardSpan>): Record<NodesDashboardSectionId, NodesDashboardSectionWidth> {
  return Object.fromEntries(
    NODES_DASHBOARD_SECTIONS.map((id) => [id, widthOf(span[id])])
  ) as Record<NodesDashboardSectionId, NodesDashboardSectionWidth>
}

/** Nearest allowed span inside the widget's limits. */
export function clampNodesDashboardSpan(id: NodesDashboardSectionId, value: number): NodesDashboardSpan {
  const { min, max } = NODES_DASHBOARD_SPAN_LIMITS[id]
  const allowed = NODES_DASHBOARD_SPANS.filter((s) => s >= min && s <= max)
  return allowed.reduce((best, s) => (Math.abs(s - value) < Math.abs(best - value) ? s : best), allowed[0])
}

/**
 * Cluster Overview (the old "Overview → Cluster" page) was removed and its content —
 * namespace/deployment/service/problem-pod counts, resource usage, capacity facts, recent
 * events — now lives here instead, so all of it defaults visible.
 */
export const defaultNodesDashboardPrefs: NodesDashboardPrefs = {
  layoutVersion: CURRENT_LAYOUT_VERSION,
  /**
   * Health first (is anything wrong?), then where the load sits (capacity, node map, trends,
   * per-node utilization, pods), then the table to act on. Rankings and fleet shape follow;
   * events are a feed, last. Reserved capacity is a sizing detail, hidden by default.
   */
  order: [...NODES_DASHBOARD_SECTIONS],
  visible: {
    health: true,
    resources: true,
    nodeMap: true,
    history: true,
    utilization: true,
    podStatus: true,
    table: true,
    topConsumers: true,
    quickInsights: true,
    versions: true,
    roles: true,
    summary: true,
    events: true,
    capacity: false
  },
  span: { ...DEFAULT_SPAN },
  width: widthsOf(DEFAULT_SPAN)
}

export function normalizeNodesDashboardPrefs(prefs?: Partial<NodesDashboardPrefs>): NodesDashboardPrefs {
  const priorVersion = prefs?.layoutVersion ?? 0
  const stale = priorVersion < CURRENT_LAYOUT_VERSION
  const crossedV4 = priorVersion < 4
  const source = stale || !prefs?.order?.length ? defaultNodesDashboardPrefs.order : prefs.order
  const known = new Set(NODES_DASHBOARD_SECTIONS)
  const filtered = [...source].filter((id, i, all) => known.has(id) && all.indexOf(id) === i)
  for (const id of defaultNodesDashboardPrefs.order) {
    if (!filtered.includes(id)) filtered.push(id)
  }
  const visible = { ...defaultNodesDashboardPrefs.visible }
  for (const id of NODES_DASHBOARD_SECTIONS) {
    const stored = prefs?.visible?.[id]
    if (typeof stored === 'boolean') visible[id] = stored
  }
  if (crossedV4) {
    for (const id of FORCE_VISIBLE_ON_V4) visible[id] = true
  }
  if (stale && !crossedV4 && prefs?.visible?.resources === false) {
    for (const id of SPLIT_FROM_RESOURCES) visible[id] = false
  }
  const span = { ...DEFAULT_SPAN }
  if (!stale) {
    for (const id of NODES_DASHBOARD_SECTIONS) {
      const stored = prefs?.span?.[id]
      if (typeof stored === 'number') span[id] = clampNodesDashboardSpan(id, stored)
    }
  }
  return {
    layoutVersion: CURRENT_LAYOUT_VERSION,
    order: filtered,
    visible,
    span,
    width: widthsOf(span)
  }
}
