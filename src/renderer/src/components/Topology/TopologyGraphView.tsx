import { Component, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import {
  Background,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  MarkerType,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node
} from '@xyflow/react'
import dagre from '@dagrejs/dagre'
import { Alert, Tooltip } from 'antd'
import { Maximize, Minus, Plus, X } from 'lucide-react'
import type {
  TopologyEdge,
  TopologyGraphResponse,
  TopologyNode,
  TopologyRelation
} from '@shared/types/topology'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import { TopologyNodeCard, topologyNodeSize, type TopologyFlowNodeData } from './TopologyNodeCard'
import {
  connectedNodeIds,
  DEFAULT_TOPOLOGY_VIEW,
  prepareTopologyGraph,
  scopeTopology,
  type TopologyViewOptions
} from './topologyGraphModel'
import '@xyflow/react/dist/style.css'

const nodeTypes = { topology: TopologyNodeCard }

const VIEW_KEY = 'ml-topology-view.v1'
/** Past this many edges the traffic dashes stop moving: the animation repaints every edge. */
const ANIMATED_EDGE_LIMIT = 120
/** Room for the overlays: view chips on top, zoom and legend at the bottom left. */
const FIT_PADDING = { top: '64px', right: '40px', bottom: '64px', left: '40px' } as const
/** Longest entrance delay, for the rightmost column. */
const MAX_ENTRANCE_DELAY = 360

/**
 * Edge colours follow the kind they come from (Service violet, Ingress orange), from the
 * chart series. Series 3 and 5 are skipped: green and pink read as healthy and failing.
 */
const RELATION_COLOR: Record<TopologyRelation, string> = {
  owns: 'var(--ml-text-tertiary)',
  selects: 'var(--ml-chart-7)',
  routes: 'var(--ml-chart-2)',
  mounts: 'var(--ml-text-tertiary)',
  dependsOn: 'var(--ml-chart-6)'
}

function loadViewOptions(): TopologyViewOptions {
  try {
    const raw = localStorage.getItem(VIEW_KEY)
    if (!raw) return DEFAULT_TOPOLOGY_VIEW
    return { ...DEFAULT_TOPOLOGY_VIEW, ...(JSON.parse(raw) as Partial<TopologyViewOptions>) }
  } catch {
    return DEFAULT_TOPOLOGY_VIEW
  }
}

function structureKey(nodes: TopologyNode[], edges: TopologyEdge[]): string {
  return `${nodes
    .map((n) => n.id)
    .sort()
    .join('|')}::${edges
    .map((e) => `${e.source}->${e.target}:${e.relation}`)
    .sort()
    .join('|')}`
}

function edgeLabel(e: TopologyEdge, relationLabel: (r: TopologyRelation) => string): string {
  const parts: string[] = [relationLabel(e.relation)]
  if (e.protocol) parts.push(e.protocol)
  if (e.ports?.length) parts.push(e.ports.slice(0, 2).join(', '))
  if (e.rateRps !== undefined) parts.push(`${e.rateRps}/s`)
  return parts.join(' · ')
}

function layoutGraph(
  topologyNodes: TopologyNode[],
  topologyEdges: TopologyEdge[],
  relationLabel: (r: TopologyRelation) => string
): { nodes: Node<TopologyFlowNodeData>[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({
    rankdir: 'LR',
    nodesep: 22,
    ranksep: 96,
    edgesep: 18,
    marginx: 32,
    marginy: 32
  })

  for (const n of topologyNodes) {
    g.setNode(n.id, topologyNodeSize(n.kind))
  }
  for (const e of topologyEdges) {
    if (g.hasNode(e.source) && g.hasNode(e.target)) {
      g.setEdge(e.source, e.target)
    }
  }
  dagre.layout(g)

  const maxX = Math.max(1, ...topologyNodes.map((n) => g.node(n.id)?.x ?? 0))
  const nodes: Node<TopologyFlowNodeData>[] = topologyNodes.map((n) => {
    const pos = g.node(n.id)
    const size = topologyNodeSize(n.kind)
    return {
      id: n.id,
      type: 'topology',
      position: { x: (pos?.x ?? 0) - size.width / 2, y: (pos?.y ?? 0) - size.height / 2 },
      data: { topology: n, delay: Math.round(((pos?.x ?? 0) / maxX) * MAX_ENTRANCE_DELAY) }
    }
  })

  const nodeIds = new Set(nodes.map((n) => n.id))
  const animate = topologyEdges.length <= ANIMATED_EDGE_LIMIT
  const edges: Edge[] = topologyEdges
    .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
    .map((e) => {
      const color = RELATION_COLOR[e.relation]
      const traffic = e.relation === 'routes' || e.relation === 'selects'
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        label: edgeLabel(e, relationLabel),
        // React Flow's own animation re-renders every frame; a CSS dash offset on traffic edges is cheaper.
        animated: false,
        className: `ml-topo-edge ml-topo-edge--${e.relation}${traffic && animate ? ' is-flowing' : ''}`,
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color },
        style: { stroke: color },
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 6,
        data: { ...e } as Record<string, unknown>
      }
    })

  return { nodes, edges }
}

/**
 * Fit once per new set of cards. React Flow queues fitView until the cards are measured,
 * so it is safe to call right after the nodes change.
 */
function FitOnLoad({ structure }: { structure: string }): null {
  const { fitView } = useReactFlow()
  const last = useRef('')
  useEffect(() => {
    if (!structure || structure === last.current) return
    last.current = structure
    void fitView({ padding: FIT_PADDING, duration: 320 })
  }, [fitView, structure])
  return null
}

/**
 * Zoom to the cards an application or insight points at. Runs after FitOnLoad, so on first
 * render the focused fit wins; cards that are hidden by the view options are left out.
 */
function FitOnFocus({ ids, rendered }: { ids: string[]; rendered: string }): null {
  const { fitView } = useReactFlow()
  const last = useRef('')
  useEffect(() => {
    const present = new Set(rendered.split('|'))
    const shown = ids.filter((id) => present.has(id))
    const key = shown.join('|')
    if (!key || key === last.current) return
    last.current = key
    void fitView({ nodes: shown.map((id) => ({ id })), padding: FIT_PADDING, maxZoom: 1.1, duration: 360 })
  }, [fitView, ids, rendered])
  return null
}

function ZoomControls(): React.JSX.Element {
  const { t } = useTranslation()
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  const buttons = [
    { label: t('topology.zoomIn'), icon: Plus, run: () => void zoomIn({ duration: 180 }) },
    { label: t('topology.zoomOut'), icon: Minus, run: () => void zoomOut({ duration: 180 }) },
    { label: t('topology.fitView'), icon: Maximize, run: () => void fitView({ padding: FIT_PADDING, duration: 320 }) }
  ]
  return (
    <div className="ml-topo-zoom" role="group" aria-label={t('topology.zoomControls')}>
      {buttons.map((b) => (
        <Tooltip key={b.label} title={b.label} placement="right">
          <button type="button" className="ml-topo-zoom__btn" aria-label={b.label} onClick={b.run}>
            <Icon icon={b.icon} variant="action" />
          </button>
        </Tooltip>
      ))}
    </div>
  )
}

function ViewToggles({
  options,
  hidden,
  onChange
}: {
  options: TopologyViewOptions
  hidden: { replicaSets: number; oldRevisions: number; configMaps: number }
  onChange: (next: TopologyViewOptions) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const chips: Array<{ key: keyof TopologyViewOptions; label: string; count?: number; disabled?: boolean; hint: string }> = [
    {
      key: 'replicaSets',
      label: t('topology.view.replicaSets'),
      count: options.replicaSets ? undefined : hidden.replicaSets,
      hint: t('topology.view.replicaSetsHint')
    },
    {
      key: 'oldRevisions',
      label: t('topology.view.oldRevisions'),
      count: options.oldRevisions && options.replicaSets ? undefined : hidden.oldRevisions,
      disabled: !options.replicaSets,
      hint: t('topology.view.oldRevisionsHint')
    },
    {
      key: 'configMaps',
      label: t('topology.view.configMaps'),
      count: options.configMaps ? undefined : hidden.configMaps,
      hint: t('topology.view.configMapsHint')
    }
  ]
  return (
    <div className="ml-topo-view" role="group" aria-label={t('topology.view.title')}>
      <span className="ml-topo-view__title">{t('topology.view.title')}</span>
      {chips.map((c) => (
        <Tooltip key={c.key} title={c.hint}>
          <button
            type="button"
            className={`ml-topo-view__chip${options[c.key] && !c.disabled ? ' is-on' : ''}`}
            aria-pressed={options[c.key] && !c.disabled}
            disabled={c.disabled}
            onClick={() => onChange({ ...options, [c.key]: !options[c.key] })}
          >
            <i aria-hidden />
            {c.label}
            {c.count ? <span className="ml-topo-view__count">{c.count}</span> : null}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}

function RelationLegend({ relations }: { relations: TopologyRelation[] }): React.JSX.Element | null {
  const { t } = useTranslation()
  if (relations.length === 0) return null
  return (
    <div className="ml-topo-legend" aria-label={t('topology.legend')}>
      {relations.map((r) => (
        <span key={r} className={`ml-topo-legend__item ml-topo-legend__item--${r}`}>
          <svg width="22" height="6" aria-hidden>
            <line x1="1" y1="3" x2="21" y2="3" stroke={RELATION_COLOR[r]} />
          </svg>
          {t(`topology.relation.${r}`)}
        </span>
      ))}
    </div>
  )
}

/** Sidebar collapse changes the canvas width without changing the graph. Refit once the width settles. */
function FitOnResize(): null {
  const { fitView } = useReactFlow()
  useEffect(() => {
    const el = document.querySelector('.ml-topo-canvas')
    if (!el) return
    let width = el.clientWidth
    let timer = 0
    const ro = new ResizeObserver(() => {
      const next = el.clientWidth
      if (Math.abs(next - width) < 24) return
      width = next
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void fitView({ padding: FIT_PADDING, duration: 200 })
      }, 80)
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      window.clearTimeout(timer)
    }
  }, [fitView])
  return null
}

class TopologyGraphErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[topology] graph render failed', error, info)
  }

  render(): ReactNode {
    if (this.state.error) return this.props.fallback
    return this.props.children
  }
}

interface TopologyGraphViewProps {
  graph: TopologyGraphResponse
  onSelectNode: (node: TopologyNode | null) => void
  focusNodeIds?: string[]
  /** Show only one application's resources and their direct neighbours. */
  scope?: { label: string; ids: string[] }
  onClearScope?: () => void
  popout?: boolean
}

function TopologyGraphCanvas({
  graph,
  onSelectNode,
  focusNodeIds,
  scope,
  onClearScope,
  popout = false
}: TopologyGraphViewProps): React.JSX.Element {
  const { t } = useTranslation()
  const [options, setOptions] = useState<TopologyViewOptions>(loadViewOptions)
  const prepared = useMemo(() => {
    const all = prepareTopologyGraph(graph, options)
    return scope ? scopeTopology(all, scope.ids) : all
  }, [graph, options, scope])
  const key = useMemo(() => structureKey(prepared.nodes, prepared.edges), [prepared.nodes, prepared.edges])
  const relationLabel = useMemo(() => (r: TopologyRelation) => t(`topology.relation.${r}`), [t])
  const laid = useMemo(() => layoutGraph(prepared.nodes, prepared.edges, relationLabel), [key, relationLabel])
  const [nodes, setNodes, onNodesChange] = useNodesState(laid.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(laid.edges)
  const lastStructure = useRef(key)
  /** Cards the user moved by hand keep their place when the graph is laid out again. */
  const dragged = useRef(new Set<string>())
  /** Set once React Flow's viewport exists; a fit requested earlier would be dropped. */
  const [flowReady, setFlowReady] = useState(false)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  function changeOptions(next: TopologyViewOptions): void {
    setOptions(next)
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  // Structure changed → full layout (preserve dragged positions when possible).
  useEffect(() => {
    if (lastStructure.current !== key) {
      lastStructure.current = key
      setNodes((prev) => {
        const prevById = new Map(prev.map((n) => [n.id, n]))
        return laid.nodes.map((n) => {
          const existing = prevById.get(n.id)
          if (!existing) return n
          return {
            ...n,
            position: dragged.current.has(n.id) ? existing.position : n.position,
            selected: existing.selected
          }
        })
      })
      setEdges(laid.edges)
    }
  }, [key, laid, setNodes, setEdges])

  // Live health / replica updates without re-layout.
  useEffect(() => {
    const byId = new Map(prepared.nodes.map((n) => [n.id, n]))
    setNodes((prev) =>
      prev.map((n) => {
        const next = byId.get(n.id)
        if (!next) return n
        const prevTopo = (n.data as TopologyFlowNodeData | undefined)?.topology
        if (prevTopo === next) return n
        if (
          prevTopo &&
          prevTopo.status === next.status &&
          prevTopo.healthDetail === next.healthDetail &&
          prevTopo.replicasReady === next.replicasReady &&
          prevTopo.replicasDesired === next.replicasDesired &&
          prevTopo.name === next.name
        ) {
          return n
        }
        return { ...n, data: { ...(n.data as TopologyFlowNodeData), topology: next } }
      })
    )
  }, [prepared.nodes, setNodes])

  // Hovering (or selecting) a card lights up everything upstream and downstream of it.
  const anchor = hoverId ?? selectedId
  const lit = useMemo(() => (anchor ? connectedNodeIds(prepared.edges, anchor) : null), [anchor, prepared.edges])
  const focus = useMemo(() => new Set(focusNodeIds ?? []), [focusNodeIds])
  const shownNodes = useMemo(
    () =>
      nodes.map((n) => {
        const cls = [lit ? (lit.has(n.id) ? 'is-lit' : 'is-dim') : '', focus.has(n.id) ? 'is-focus' : '']
          .filter(Boolean)
          .join(' ')
        return cls === (n.className ?? '') ? n : { ...n, className: cls }
      }),
    [nodes, lit, focus]
  )
  const shownEdges = useMemo(
    () =>
      lit
        ? edges.map((e) => {
            const on = lit.has(e.source) && lit.has(e.target)
            const base = (e.className ?? '').replace(/ is-(lit|dim)/g, '')
            return { ...e, className: `${base} ${on ? 'is-lit' : 'is-dim'}` }
          })
        : edges,
    [edges, lit]
  )
  // Fit on the cards React Flow actually holds: the layout effect above runs after child effects,
  // so keying the fit on `key` alone would fit the previous set of cards.
  const renderedKey = useMemo(() => nodes.map((n) => n.id).join('|'), [nodes])
  const relations = useMemo(
    () => (Object.keys(RELATION_COLOR) as TopologyRelation[]).filter((r) => prepared.edges.some((e) => e.relation === r)),
    [prepared.edges]
  )

  return (
    <div className={`ml-topo-canvas${popout ? ' ml-topo-canvas--popout' : ''}${lit ? ' has-highlight' : ''}`}>
      <ReactFlow
        nodes={shownNodes}
        edges={shownEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onInit={() => setFlowReady(true)}
        nodeTypes={nodeTypes}
        minZoom={0.1}
        maxZoom={3}
        nodesDraggable
        nodesConnectable={false}
        elementsSelectable
        panOnDrag
        zoomOnScroll
        zoomOnPinch
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: true }}
        onNodeDragStop={(_e, node) => dragged.current.add(node.id)}
        onNodeMouseEnter={(_e, node) => setHoverId(node.id)}
        onNodeMouseLeave={() => setHoverId(null)}
        onNodeClick={(_e, node) => {
          const topo = (node.data as TopologyFlowNodeData | undefined)?.topology
          setSelectedId(node.id)
          if (topo) onSelectNode(topo)
        }}
        onPaneClick={() => {
          setSelectedId(null)
          onSelectNode(null)
        }}
      >
        <Background gap={20} size={1.2} color="var(--ml-border-secondary)" />
        {flowReady ? <FitOnLoad structure={renderedKey} /> : null}
        {flowReady && focusNodeIds?.length ? <FitOnFocus ids={focusNodeIds} rendered={renderedKey} /> : null}
        <FitOnResize />
        <Panel position="top-left" className="nopan nodrag nowheel">
          <div className="ml-topo-top-left">
            {scope ? (
              <div className="ml-topo-scope">
                <span className="ml-topo-scope__label">{t('topology.scope.label')}</span>
                <span className="ml-topo-scope__name">{scope.label}</span>
                {onClearScope ? (
                  <Tooltip title={t('topology.scope.clear')}>
                    <button
                      type="button"
                      className="ml-topo-scope__clear"
                      onClick={onClearScope}
                      aria-label={t('topology.scope.clear')}
                    >
                      <Icon icon={X} variant="micro" />
                    </button>
                  </Tooltip>
                ) : null}
              </div>
            ) : null}
            <ViewToggles options={options} hidden={prepared.hidden} onChange={changeOptions} />
          </div>
        </Panel>
        <Panel position="bottom-left" className="ml-topo-bottom-left nopan nodrag nowheel">
          <ZoomControls />
          <RelationLegend relations={relations} />
        </Panel>
        {/* MiniMap only for mid-size graphs — large maps re-render every frame. */}
        {prepared.nodes.length > 0 && prepared.nodes.length <= 80 ? (
          <MiniMap
            pannable
            zoomable
            className="nopan nodrag nowheel ml-topo-minimap"
            bgColor="transparent"
            maskColor="color-mix(in srgb, var(--ml-bg-layout) 55%, transparent)"
            nodeBorderRadius={4}
            // Healthy cards stay quiet; only problems take a status colour.
            nodeColor={(n) => {
              const s = (n.data as TopologyFlowNodeData | undefined)?.topology?.status
              if (s === 'error') return 'var(--ml-status-danger-solid)'
              if (s === 'degraded') return 'var(--ml-status-warning-solid)'
              return 'color-mix(in srgb, var(--ml-text) 32%, transparent)'
            }}
          />
        ) : null}
      </ReactFlow>
      {prepared.nodes.length === 0 && <div className="ml-topo-empty-overlay">{t('topology.empty')}</div>}
    </div>
  )
}

export function TopologyGraphView(props: TopologyGraphViewProps): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <TopologyGraphErrorBoundary
      fallback={
        <Alert
          type="error"
          showIcon
          message={t('topology.error')}
          description={t('topology.graphCrash')}
        />
      }
    >
      <ReactFlowProvider>
        <TopologyGraphCanvas {...props} />
      </ReactFlowProvider>
    </TopologyGraphErrorBoundary>
  )
}
