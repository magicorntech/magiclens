import type { ColumnsType, TableProps } from 'antd/es/table'
import type { ReactNode } from 'react'
import type { ResourceListItem } from '@shared/types/resource'
import type { NodeMetricsResponse } from '@shared/types/metrics'
import {
  NODES_DASHBOARD_SPAN_LIMITS,
  clampNodesDashboardSpan,
  defaultNodesDashboardPrefs,
  type NodesDashboardSectionId
} from '@shared/types/nodesDashboard'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Tooltip } from 'antd'
import { DEFAULT_TABLE_PAGE_SIZE } from '../../utils/tablePagination'
import { estimateTableTotalHeight } from '../../utils/tableLayout'
import { useClusterMetrics } from '../../queries/useClusterMetrics'
import { useResourceList } from '../../queries/useResourceList'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { useClusterStore } from '../../stores/clusterStore'
import { NodesCapacityHeadroomBody } from './NodesFleetWidgets'
import { ResizableTable } from '../../utils/ResizableTable'
import { EmptyState } from '../ResourceTable/EmptyErrorStates'
import { ClusterEventsPanel } from '../ResourceTable/ClusterEventsPanel'
import { OverviewPage } from '../Overview/OverviewPage'
import { Icon } from '../ui/Icon'
import { Minus, Plus } from 'lucide-react'
import {
  aggregatePodStatsByNode,
  buildQuickInsights,
  topCpuNodes,
  topMemoryNodes,
  topPodNodes,
  topRestartNodes
} from './nodesOverviewUtils'
import { DashboardView } from '../Dashboard/DashboardView'
import { Widget, type WidgetShell } from '../Dashboard/Widget'
import { useNodeUsage } from './dashboard/useNodeFleet'
import {
  CapacityWidget,
  FleetHealthWidget,
  FleetShareWidget,
  NodeMapWidget,
  PodStatusWidget,
  QuickInsightsWidget,
  TopConsumersWidget,
  UsageHistoryWidget,
  UtilizationWidget,
  WorkloadCountsWidget
} from './dashboard/NodesWidgets'
import './dashboard/nodesDashboard.css'

interface NodesOverviewPageProps {
  clusterId: string
  isActive: boolean
  filtered: ResourceListItem[]
  visibleColumns: ColumnsType<ResourceListItem>
  tableKey: string
  tableLayoutEpoch?: number
  tableLoading?: boolean
  selectedItem: ResourceListItem | null
  selectedRowKeys: string[]
  onSelectItem: (item: ResourceListItem | null) => void
  onSelectRowKeys: (keys: string[]) => void
  onTableChange: TableProps<ResourceListItem>['onChange']
  paginationProps: (total: number) => TableProps<ResourceListItem>['pagination']
  nodeMetrics?: NodeMetricsResponse
  columnPicker?: ReactNode
  tablePageSize?: number
}

const TABLE_HEIGHT_KEY = 'ml-nodes-table-height'
const TABLE_HEIGHT_CUSTOMIZED_KEY = 'ml-nodes-table-height-custom-v2'
const TABLE_MIN_HEIGHT = 200
const TABLE_MAX_HEIGHT = 900
const TABLE_DEFAULT_HEIGHT = 420
const TABLE_STEP = 48

interface ResizableHeightConfig {
  storageKey: string
  min: number
  max: number
  defaultHeight: number
  autoUntilCustomizedKey?: string
}

function clampHeight(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function readStoredHeight(config: ResizableHeightConfig): number {
  try {
    const raw = localStorage.getItem(config.storageKey)
    const n = raw ? Number(raw) : config.defaultHeight
    return Number.isFinite(n) ? clampHeight(n, config.min, config.max) : config.defaultHeight
  } catch {
    return config.defaultHeight
  }
}

function persistHeight(storageKey: string, height: number): void {
  try {
    localStorage.setItem(storageKey, String(height))
  } catch {
    // ignore
  }
}

function readCustomized(autoKey?: string): boolean {
  if (!autoKey) return true
  try {
    return localStorage.getItem(autoKey) === '1'
  } catch {
    return false
  }
}

function useResizableHeight(config: ResizableHeightConfig) {
  const [height, setHeight] = useState(() => readStoredHeight(config))
  const [isCustomized, setIsCustomized] = useState(() => readCustomized(config.autoUntilCustomizedKey))

  const updateHeight = useCallback(
    (next: number, options?: { markCustomized?: boolean; persist?: boolean }) => {
      const clamped = clampHeight(next, config.min, config.max)
      setHeight(clamped)
      if (options?.persist !== false) persistHeight(config.storageKey, clamped)
      const markCustomized = options?.markCustomized !== false
      if (markCustomized && config.autoUntilCustomizedKey) {
        try {
          localStorage.setItem(config.autoUntilCustomizedKey, '1')
        } catch {
          // ignore
        }
        setIsCustomized(true)
      }
    },
    [config.autoUntilCustomizedKey, config.min, config.max, config.storageKey]
  )

  const startResize = useCallback(
    (e: React.MouseEvent, currentHeight: number) => {
      e.preventDefault()
      e.stopPropagation()
      const startY = e.clientY
      const startHeight = currentHeight
      // One layout per frame while dragging; storage is written once, on release. Each mousemove
      // used to re-render the whole page and write localStorage synchronously.
      let pending: number | null = null
      let frame = 0
      const onMove = (ev: MouseEvent): void => {
        pending = startHeight + (ev.clientY - startY)
        if (frame) return
        frame = requestAnimationFrame(() => {
          frame = 0
          if (pending !== null) updateHeight(pending, { persist: false })
        })
      }
      const onUp = (): void => {
        if (frame) cancelAnimationFrame(frame)
        if (pending !== null) updateHeight(pending)
        document.removeEventListener('mousemove', onMove)
        document.removeEventListener('mouseup', onUp)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
      }
      document.body.style.cursor = 'row-resize'
      document.body.style.userSelect = 'none'
      document.addEventListener('mousemove', onMove)
      document.addEventListener('mouseup', onUp)
    },
    [updateHeight]
  )

  return { height, updateHeight, startResize, isCustomized }
}


interface NodesTableProps {
  tableKey: string
  layoutEpoch: number
  loading: boolean
  columns: ColumnsType<ResourceListItem>
  nodes: ResourceListItem[]
  paginationProps: (total: number) => TableProps<ResourceListItem>['pagination']
  onTableChange: TableProps<ResourceListItem>['onChange']
  selectedId: string | null
  selectedRowKeys: string[]
  onSelectItem: (item: ResourceListItem | null) => void
  onSelectRowKeys: (keys: string[]) => void
}

/**
 * The node list. Memoised with stable row callbacks: antd re-renders every cell whenever the
 * table re-renders, and the page above re-renders for each metrics poll and widget change.
 */
const NodesTable = memo(function NodesTable({
  tableKey,
  layoutEpoch,
  loading,
  columns,
  nodes,
  paginationProps,
  onTableChange,
  selectedId,
  selectedRowKeys,
  onSelectItem,
  onSelectRowKeys
}: NodesTableProps): React.JSX.Element {
  const pagination = useMemo(() => paginationProps(nodes.length), [paginationProps, nodes.length])
  const rowSelection = useMemo<TableProps<ResourceListItem>['rowSelection']>(
    () => ({ selectedRowKeys, onChange: (keys) => onSelectRowKeys(keys as string[]) }),
    [selectedRowKeys, onSelectRowKeys]
  )
  const onRow = useCallback(
    (record: ResourceListItem) => ({ onClick: () => onSelectItem(record) }),
    [onSelectItem]
  )
  const rowClassName = useCallback(
    (record: ResourceListItem) => (selectedId === record.id ? 'ml-nodes-table-row--selected' : ''),
    [selectedId]
  )
  return (
    <ResizableTable
      tableKey={tableKey}
      layoutEpoch={layoutEpoch}
      loading={loading}
      rowKey="id"
      columns={columns}
      dataSource={nodes}
      pagination={pagination}
      size="small"
      className="ml-nodes-table"
      fitPageSize
      virtualScroll={nodes.length > 100}
      onChange={onTableChange}
      rowSelection={rowSelection}
      onRow={onRow}
      rowClassName={rowClassName}
    />
  )
})

/**
 * The Nodes page as a dashboard of widgets the user arranges: drag a widget's handle to move
 * it, drag its right edge (or use its menu) to resize it, hide it from the menu and bring it
 * back from "Add widget". Order, widths and visibility persist in display settings and are the
 * same ones Settings → Display → Nodes page layout edits.
 */
export const NodesOverviewPage = memo(NodesOverviewPageInner)

function NodesOverviewPageInner({
  clusterId,
  isActive,
  filtered,
  visibleColumns,
  tableKey,
  tableLayoutEpoch = 0,
  tableLoading = false,
  selectedItem,
  selectedRowKeys,
  onSelectItem,
  onSelectRowKeys,
  onTableChange,
  paginationProps,
  nodeMetrics,
  columnPicker,
  tablePageSize = DEFAULT_TABLE_PAGE_SIZE
}: NodesOverviewPageProps): React.JSX.Element {
  const { t } = useTranslation()
  const prefs = useDisplaySettingsStore((s) => s.nodesDashboard)
  const setPrefs = useDisplaySettingsStore((s) => s.setNodesDashboardPrefs)
  const navigateToResource = useClusterStore((s) => s.navigateToResource)
  const openResourceKind = useClusterStore((s) => s.openResourceKind)
  const tablePanelRef = useRef<HTMLDivElement>(null)
  const tableResize = useResizableHeight({
    storageKey: TABLE_HEIGHT_KEY,
    autoUntilCustomizedKey: TABLE_HEIGHT_CUSTOMIZED_KEY,
    min: TABLE_MIN_HEIGHT,
    max: TABLE_MAX_HEIGHT,
    defaultHeight: TABLE_DEFAULT_HEIGHT
  })

  const { data: clusterMetrics, isLoading: metricsLoading } = useClusterMetrics(clusterId, isActive)
  const { data: podsData } = useResourceList(clusterId, 'ALL', 'Pods', isActive)
  // Moved here from the removed Cluster Overview page — same cluster-wide counts.
  const { data: nsData } = useResourceList(clusterId, 'ALL', 'Namespaces', isActive)
  const { data: deployData } = useResourceList(clusterId, 'ALL', 'Deployments', isActive)
  const { data: svcData } = useResourceList(clusterId, 'ALL', 'Services', isActive)

  const nsCount = nsData && !('error' in nsData) ? nsData.items.length : 0
  const deployCount = deployData && !('error' in deployData) ? deployData.items.length : 0
  const svcCount = svcData && !('error' in svcData) ? svcData.items.length : 0
  const warningPods = useMemo(
    () =>
      podsData && !('error' in podsData)
        ? podsData.items.filter((p) => /crash|error|fail|pending|unknown/i.test(p.statusText))
        : [],
    [podsData]
  )

  const showTable = prefs.visible.table
  const tableFluid = showTable && !tableResize.isCustomized

  function measureTableHeight(): number {
    const measured = tablePanelRef.current?.getBoundingClientRect().height
    return measured && measured > 0 ? clampHeight(measured, TABLE_MIN_HEIGHT, TABLE_MAX_HEIGHT) : TABLE_DEFAULT_HEIGHT
  }

  function adjustTableHeight(delta: number): void {
    const base = tableResize.isCustomized ? tableResize.height : measureTableHeight()
    tableResize.updateHeight(base + delta)
  }

  useEffect(() => {
    if (!showTable || tableResize.isCustomized) return
    const total = estimateTableTotalHeight(filtered.length, tablePageSize, 'small')
    tableResize.updateHeight(clampHeight(total + 14, TABLE_MIN_HEIGHT, TABLE_MAX_HEIGHT), {
      markCustomized: false
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync panel when page size / row count changes
  }, [showTable, filtered.length, tablePageSize, tableResize.isCustomized])

  const podStats = useMemo(() => {
    if (!podsData || 'error' in podsData) return new Map()
    return aggregatePodStatsByNode(podsData.items)
  }, [podsData])

  const metrics = useMemo(() => nodeMetrics?.nodes ?? [], [nodeMetrics])
  const { rows: usage } = useNodeUsage(clusterId, isActive, filtered, metrics, podStats)

  const insights = useMemo(() => buildQuickInsights(filtered, metrics, podStats), [metrics, filtered, podStats])

  const topConsumers = useMemo(
    () => ({
      cpu: topCpuNodes(metrics, 5),
      memory: topMemoryNodes(metrics, 5),
      pods: topPodNodes(podStats, 5),
      restarts: topRestartNodes(podStats, 5)
    }),
    [metrics, podStats]
  )

  const handleNavigateToNode = useCallback(
    (nodeName: string): void => {
      navigateToResource(clusterId, { kind: 'Nodes', namespace: '', name: nodeName })
      const match = filtered.find((n) => n.name === nodeName)
      if (match) onSelectItem(match)
    },
    [clusterId, filtered, navigateToResource, onSelectItem]
  )
  const openPods = useCallback(() => openResourceKind(clusterId, 'Pods'), [clusterId, openResourceKind])

  const startTableResize = useCallback(
    (e: React.MouseEvent) => {
      const height = tableResize.isCustomized ? tableResize.height : measureTableHeight()
      if (!tableResize.isCustomized) tableResize.updateHeight(height)
      tableResize.startResize(e, height)
    },
    [tableResize]
  )

  const versionKey = useCallback((n: ResourceListItem) => n.columns.version || t('nodesOverview.charts.unknown'), [t])
  const roleKey = useCallback((n: ResourceListItem) => n.columns.roles || t('nodesOverview.widgets.noRole'), [t])
  const versionCount = useMemo(() => new Set(filtered.map(versionKey)).size, [filtered, versionKey])
  const notReadyCount = filtered.filter((n) => n.statusText !== 'Ready').length

  const resizeWidget = (id: NodesDashboardSectionId, span: number): void => {
    void setPrefs({ ...prefs, span: { ...prefs.span, [id]: clampNodesDashboardSpan(id, span) } })
  }
  const hideWidget = (id: NodesDashboardSectionId): void => {
    void setPrefs({ ...prefs, visible: { ...prefs.visible, [id]: false } })
  }
  const showWidget = (id: NodesDashboardSectionId): void => {
    // A widget brought back lands at the top, where the user is looking, not at its old slot.
    const order = [id, ...prefs.order.filter((x) => x !== id)]
    void setPrefs({ ...prefs, order, visible: { ...prefs.visible, [id]: true } })
  }
  const resetLayout = (): void => {
    void setPrefs({ ...defaultNodesDashboardPrefs, layoutVersion: defaultNodesDashboardPrefs.layoutVersion })
  }

  const metricsPending = metricsLoading || !clusterMetrics
  const skeleton = (height: number): ReactNode => <div className="ml-skeleton-row" style={{ height }} />

  function renderWidget(id: NodesDashboardSectionId, shell: WidgetShell): ReactNode {
    switch (id) {
      case 'health':
        return metricsPending ? (
          <Widget {...shell}>{skeleton(96)}</Widget>
        ) : (
          <FleetHealthWidget
            shell={shell}
            summary={clusterMetrics}
            rows={usage}
            onOpenNode={handleNavigateToNode}
            onOpenPods={openPods}
          />
        )
      case 'resources':
        return metricsPending ? <Widget {...shell}>{skeleton(150)}</Widget> : <CapacityWidget shell={shell} summary={clusterMetrics} />
      case 'nodeMap':
        return <NodeMapWidget shell={shell} rows={usage} onOpenNode={handleNavigateToNode} />
      case 'history':
        return (
          <UsageHistoryWidget
            shell={shell}
            clusterId={clusterId}
            isActive={isActive}
            rows={usage}
            onOpenNode={handleNavigateToNode}
          />
        )
      case 'utilization':
        return <UtilizationWidget shell={shell} rows={usage} onOpenNode={handleNavigateToNode} />
      case 'podStatus':
        return metricsPending ? (
          <Widget {...shell}>{skeleton(150)}</Widget>
        ) : (
          <PodStatusWidget shell={shell} summary={clusterMetrics} onOpenPods={openPods} />
        )
      case 'topConsumers':
        return <TopConsumersWidget shell={shell} lists={topConsumers} onOpenNode={handleNavigateToNode} />
      case 'quickInsights':
        return <QuickInsightsWidget shell={shell} insights={insights} onOpenNode={handleNavigateToNode} />
      case 'versions':
        return (
          <FleetShareWidget
            shell={shell}
            nodes={filtered}
            keyOf={versionKey}
            chip={
              versionCount > 1
                ? { label: t('nodesOverview.widgets.versionsSkew', { count: versionCount }), tone: 'warn' }
                : { label: t('nodesOverview.widgets.versionsUniform'), tone: 'good' }
            }
            onOpenNode={handleNavigateToNode}
          />
        )
      case 'roles':
        return (
          <FleetShareWidget
            shell={shell}
            nodes={filtered}
            keyOf={roleKey}
            chip={
              notReadyCount > 0
                ? { label: t('nodesOverview.health.notReady', { count: notReadyCount }), tone: 'bad' }
                : { label: t('nodesOverview.health.ready', { count: filtered.length }), tone: 'good' }
            }
            onOpenNode={handleNavigateToNode}
          />
        )
      case 'summary':
        return (
          <WorkloadCountsWidget
            shell={shell}
            items={[
              { key: 'ns', label: t('clusterOverview.namespaces'), value: nsCount, onClick: () => openResourceKind(clusterId, 'Namespaces') },
              { key: 'deploy', label: t('clusterOverview.deployments'), value: deployCount, onClick: () => openResourceKind(clusterId, 'Deployments') },
              { key: 'svc', label: t('clusterOverview.services'), value: svcCount, onClick: () => openResourceKind(clusterId, 'Services') },
              {
                key: 'problems',
                label: t('clusterOverview.problemPods'),
                value: warningPods.length,
                tone: warningPods.length > 0 ? 'warn' : undefined,
                onClick: () => {
                  const first = warningPods[0]
                  if (first) navigateToResource(clusterId, { kind: 'Pods', namespace: first.namespace, name: first.name })
                  else openPods()
                }
              }
            ]}
          />
        )
      case 'capacity':
        return (
          <Widget {...shell}>{metricsPending ? skeleton(72) : <NodesCapacityHeadroomBody data={clusterMetrics} />}</Widget>
        )
      case 'events':
        return (
          <Widget {...shell} flush className="ml-widget--events">
            <ClusterEventsPanel clusterId={clusterId} isActive={isActive} compact embedded />
          </Widget>
        )
      case 'table':
        return (
          <Widget
            {...shell}
            flush
            className="ml-widget--table"
            stat={t('nodesOverview.tableCount', { count: filtered.length })}
            extra={
              <span className="ml-widget__inline-tools">
                <Tooltip title={t('nodesOverview.shrinkTable')}>
                  <button type="button" className="ml-widget__tool" aria-label={t('nodesOverview.shrinkTable')} onClick={() => adjustTableHeight(-TABLE_STEP)}>
                    <Icon icon={Minus} variant="micro" />
                  </button>
                </Tooltip>
                <Tooltip title={t('nodesOverview.growTable')}>
                  <button type="button" className="ml-widget__tool" aria-label={t('nodesOverview.growTable')} onClick={() => adjustTableHeight(TABLE_STEP)}>
                    <Icon icon={Plus} variant="micro" />
                  </button>
                </Tooltip>
                {columnPicker ?? null}
              </span>
            }
          >
            <div
              ref={tablePanelRef}
              className={`ml-nodes-page__table-panel${tableFluid ? ' ml-nodes-page__table-panel--fluid' : ''}`}
              style={tableFluid ? undefined : { height: tableResize.height }}
            >
              <div className="ml-nodes-page__table-body">
                {!tableLoading && filtered.length === 0 ? (
                  <EmptyState title={t('nodesOverview.emptyTitle')} description={t('nodesOverview.emptyHint')} variant="default" />
                ) : (
                  <NodesTable
                    tableKey={tableKey}
                    layoutEpoch={tableLayoutEpoch}
                    loading={tableLoading}
                    columns={visibleColumns}
                    nodes={filtered}
                    paginationProps={paginationProps}
                    onTableChange={onTableChange}
                    selectedId={selectedItem?.id ?? null}
                    selectedRowKeys={selectedRowKeys}
                    onSelectItem={onSelectItem}
                    onSelectRowKeys={onSelectRowKeys}
                  />
                )}
              </div>
              <div
                className="ml-nodes-page__panel-resize"
                role="separator"
                aria-orientation="horizontal"
                aria-label={t('nodesOverview.resizeTable')}
                onMouseDown={startTableResize}
              >
                <span className="ml-nodes-page__panel-resize-grip" aria-hidden />
              </div>
            </div>
          </Widget>
        )
      default:
        return null
    }
  }

  const visibleIds = prefs.order.filter((id) => prefs.visible[id])
  const hiddenIds = prefs.order.filter((id) => !prefs.visible[id])
  const titleOf = (id: NodesDashboardSectionId): string => t(`settings.nodesSections.${id}`)

  const isDefaultLayout =
    prefs.order.join('|') === defaultNodesDashboardPrefs.order.join('|') &&
    (Object.keys(prefs.span) as NodesDashboardSectionId[]).every((id) => prefs.span[id] === defaultNodesDashboardPrefs.span[id]) &&
    (Object.keys(prefs.visible) as NodesDashboardSectionId[]).every((id) => prefs.visible[id] === defaultNodesDashboardPrefs.visible[id])

  return (
    <OverviewPage>
      <DashboardView
        widgets={visibleIds.map((id) => ({
          id,
          title: titleOf(id),
          span: prefs.span[id],
          min: NODES_DASHBOARD_SPAN_LIMITS[id].min,
          max: NODES_DASHBOARD_SPAN_LIMITS[id].max,
          render: (shell) => renderWidget(id, shell)
        }))}
        hidden={hiddenIds.map((id) => ({ id, title: titleOf(id) }))}
        isDefault={isDefaultLayout}
        onReorder={(ids) => {
          const visible = ids as NodesDashboardSectionId[]
          void setPrefs({ ...prefs, order: [...visible, ...prefs.order.filter((id) => !visible.includes(id))] })
        }}
        onResize={(id, span) => resizeWidget(id as NodesDashboardSectionId, span)}
        onHide={(id) => hideWidget(id as NodesDashboardSectionId)}
        onShow={(id) => showWidget(id as NodesDashboardSectionId)}
        onReset={resetLayout}
      />
    </OverviewPage>
  )
}
