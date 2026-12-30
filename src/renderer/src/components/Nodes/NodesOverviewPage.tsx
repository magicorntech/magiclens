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
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Tooltip } from 'antd'
import { DEFAULT_NODES_TABLE_PAGE_SIZE } from '../../stores/tablePageSizeStore'
import { clampHeight, useResizableHeight } from './useResizableHeight'
import { estimateTableTotalHeight } from '../../utils/tableLayout'
import { useClusterMetrics } from '../../queries/useClusterMetrics'
import { useResourceList } from '../../queries/useResourceList'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { useClusterStore } from '../../stores/clusterStore'
import { ResizableTable } from '../../utils/ResizableTable'
import { EmptyState } from '../ResourceTable/EmptyErrorStates'
import { ClusterEventsPanel } from '../ResourceTable/ClusterEventsPanel'
import { OverviewPage } from '../Overview/OverviewPage'
import { Icon } from '../ui/Icon'
import { Minus, Plus } from 'lucide-react'
import {
  aggregatePodStatsByNode,
  buildQuickInsights,
  heightForKey,
  problemPods,
  resolveList,
  resolveSummary,
  topCpuNodes,
  topMemoryNodes,
  topPodNodes,
  topRestartNodes
} from './nodesOverviewUtils'
import { DashboardView } from '../Dashboard/DashboardView'
import { Widget, WidgetEmpty, WidgetError, WidgetSkeleton, type WidgetShell } from '../Dashboard/Widget'
import { useNodeUsage } from './dashboard/useNodeFleet'
import {
  CapacityWidget,
  FleetHealthWidget,
  FleetShareWidget,
  NodeMapWidget,
  PodStatusWidget,
  QuickInsightsWidget,
  ReservedCapacityWidget,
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
// v3: the card went back to fitting its page of rows for everyone; a drag made before that no longer pins it.
const TABLE_HEIGHT_CUSTOMIZED_KEY = 'ml-nodes-table-height-custom-v3'
const TABLE_MIN_HEIGHT = 200
const TABLE_MAX_HEIGHT = 900
const TABLE_DEFAULT_HEIGHT = 420
const TABLE_STEP = 48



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
  tablePageSize = DEFAULT_NODES_TABLE_PAGE_SIZE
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

  const metricsQuery = useClusterMetrics(clusterId, isActive)
  const { data: metricsData, isLoading: metricsLoading, isError: metricsFailed, error: metricsError } = metricsQuery
  // A failed or switched-off summary query must end in a message, never in a skeleton that stays.
  const summaryState = useMemo(
    () => resolveSummary({ data: metricsData, isLoading: metricsLoading, isError: metricsFailed, error: metricsError }),
    [metricsData, metricsLoading, metricsFailed, metricsError]
  )
  const { data: podsData, isLoading: podsLoading } = useResourceList(clusterId, 'ALL', 'Pods', isActive)
  // Moved here from the removed Cluster Overview page — same cluster-wide counts.
  const { data: nsData, isLoading: nsLoading } = useResourceList(clusterId, 'ALL', 'Namespaces', isActive)
  const { data: deployData, isLoading: deployLoading } = useResourceList(clusterId, 'ALL', 'Deployments', isActive)
  const { data: svcData, isLoading: svcLoading } = useResourceList(clusterId, 'ALL', 'Services', isActive)

  // A list that is loading or failed has no count: the widgets show a placeholder, not 0.
  const pods = useMemo(() => resolveList({ data: podsData, isLoading: podsLoading }), [podsData, podsLoading])
  const namespaces = useMemo(() => resolveList({ data: nsData, isLoading: nsLoading }), [nsData, nsLoading])
  const deployments = useMemo(() => resolveList({ data: deployData, isLoading: deployLoading }), [deployData, deployLoading])
  const services = useMemo(() => resolveList({ data: svcData, isLoading: svcLoading }), [svcData, svcLoading])
  const warningPods = useMemo(() => problemPods(pods.items), [pods])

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

  // A new page size (picked in the table or in Settings) lets the card fit its rows again, even
  // after a drag; dragging afterwards holds until the size changes once more.
  const fittedPageSize = useRef(tablePageSize)
  const resetTableHeight = tableResize.resetToAuto
  useEffect(() => {
    if (fittedPageSize.current === tablePageSize) return
    fittedPageSize.current = tablePageSize
    resetTableHeight()
  }, [tablePageSize, resetTableHeight])

  const podStats = useMemo(() => (pods.state === 'ready' ? aggregatePodStatsByNode(pods.items) : undefined), [pods])

  const metrics = useMemo(() => nodeMetrics?.nodes ?? [], [nodeMetrics])
  const { rows: usage } = useNodeUsage(clusterId, isActive, filtered, metrics, podStats)

  const insights = useMemo(() => buildQuickInsights(filtered, metrics, podStats), [metrics, filtered, podStats])

  const topConsumers = useMemo(
    () => ({
      cpu: topCpuNodes(metrics),
      memory: topMemoryNodes(metrics),
      pods: podStats ? topPodNodes(podStats) : [],
      restarts: podStats ? topRestartNodes(podStats) : []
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
  // Keyboard path for the same edge: the drag alone would leave it mouse-only.
  const onTableResizeKey = (e: React.KeyboardEvent): void => {
    const base = tableResize.isCustomized ? tableResize.height : measureTableHeight()
    const next = heightForKey(e.key, base, { min: TABLE_MIN_HEIGHT, max: TABLE_MAX_HEIGHT, step: TABLE_STEP })
    if (next === null) return
    e.preventDefault()
    tableResize.updateHeight(next)
  }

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

  const summary = summaryState.status === 'ready' ? summaryState.summary : null
  // The node list is the table's own data; until it arrives the node widgets have nothing to say.
  const nodesLoading = tableLoading && filtered.length === 0
  /** Body of a summary-driven widget while the summary is loading, failed or switched off. */
  const summaryFallback = (blocks: readonly number[], columns = false): ReactNode =>
    summaryState.status === 'loading' ? (
      <WidgetSkeleton blocks={blocks} columns={columns} />
    ) : summaryState.status === 'error' ? (
      <WidgetError
        message={t('nodesOverview.states.summaryError')}
        detail={summaryState.message}
        onRetry={() => void metricsQuery.refetch()}
        retrying={metricsQuery.isFetching}
      />
    ) : (
      <WidgetEmpty>{t('nodesOverview.states.summaryIdle')}</WidgetEmpty>
    )

  function renderWidget(id: NodesDashboardSectionId, shell: WidgetShell): ReactNode {
    switch (id) {
      case 'health':
        return !summary ? (
          <Widget {...shell}>{summaryFallback([96, 96, 96, 96], true)}</Widget>
        ) : (
          <FleetHealthWidget
            shell={shell}
            summary={summary}
            rows={usage}
            onOpenNode={handleNavigateToNode}
            onOpenPods={openPods}
          />
        )
      case 'resources':
        return !summary ? (
          <Widget {...shell}>{summaryFallback([152, 152, 152], true)}</Widget>
        ) : (
          <CapacityWidget shell={shell} summary={summary} />
        )
      case 'nodeMap':
        return <NodeMapWidget shell={shell} rows={usage} loading={nodesLoading} onOpenNode={handleNavigateToNode} />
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
        return <UtilizationWidget shell={shell} rows={usage} loading={nodesLoading} onOpenNode={handleNavigateToNode} />
      case 'podStatus':
        return !summary ? (
          <Widget {...shell}>{summaryFallback([152])}</Widget>
        ) : (
          <PodStatusWidget shell={shell} summary={summary} onOpenPods={openPods} />
        )
      case 'topConsumers':
        return <TopConsumersWidget shell={shell} lists={topConsumers} podsState={pods.state} onOpenNode={handleNavigateToNode} />
      case 'quickInsights':
        return <QuickInsightsWidget shell={shell} insights={insights} loading={nodesLoading} onOpenNode={handleNavigateToNode} />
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
            loading={nodesLoading}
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
            loading={nodesLoading}
            onOpenNode={handleNavigateToNode}
          />
        )
      case 'summary':
        return (
          <WorkloadCountsWidget
            shell={shell}
            items={[
              { key: 'ns', label: t('clusterOverview.namespaces'), value: namespaces.items.length, state: namespaces.state, onClick: () => openResourceKind(clusterId, 'Namespaces') },
              { key: 'deploy', label: t('clusterOverview.deployments'), value: deployments.items.length, state: deployments.state, onClick: () => openResourceKind(clusterId, 'Deployments') },
              { key: 'svc', label: t('clusterOverview.services'), value: services.items.length, state: services.state, onClick: () => openResourceKind(clusterId, 'Services') },
              {
                key: 'problems',
                label: t('clusterOverview.problemPods'),
                value: warningPods.length,
                state: pods.state,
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
        return !summary ? (
          <Widget {...shell}>{summaryFallback([64, 64, 64], true)}</Widget>
        ) : (
          <ReservedCapacityWidget shell={shell} summary={summary} />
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
                tabIndex={0}
                aria-orientation="horizontal"
                aria-label={t('nodesOverview.resizeTable')}
                aria-valuemin={TABLE_MIN_HEIGHT}
                aria-valuemax={TABLE_MAX_HEIGHT}
                aria-valuenow={Math.round(tableResize.height)}
                title={t('nodesOverview.resizeTableHint')}
                onMouseDown={startTableResize}
                onKeyDown={onTableResizeKey}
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
