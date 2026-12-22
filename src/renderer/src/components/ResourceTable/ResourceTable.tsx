import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Input, Splitter } from 'antd'
import { Plus, Search, Trash2 } from 'lucide-react'
import { Icon } from '../ui/Icon'
import { useQueryClient } from '@tanstack/react-query'
import type { ColumnsType, TableProps } from 'antd/es/table'
import type { SorterResult } from 'antd/es/table/interface'
import type { ResourceKind } from '@shared/resourceKinds'
import { isNamespaceScoped } from '@shared/resourceKinds'
import { isNoNamespaceSelection, showsNamespaceColumn } from '@shared/namespaceSelection'
import type { ResourceListItem } from '@shared/types/resource'
import { useResourceList } from '../../queries/useResourceList'
import { useNodeMetrics } from '../../queries/useNodeMetrics'
import { podMetricsKey, podMetricsNamespace } from '../../queries/usePodTableMetrics'
import { getPodUsage, podUsageScope, usePodUsageVersion } from '../../stores/podUsageStore'
import { LivePodUsageCell, PodUsagePublisher } from '../Metrics/LivePodUsageCell'
import { hpaTargetUsage } from './hpaUsage'
import { useHpaTargetUsage } from './useHpaTargetUsage'
import { pvcMetricsKey, usePvcTableMetrics } from '../../queries/usePvcTableMetrics'
import { useTlsCerts } from '../../queries/useTlsCerts'
import { tlsCertKey } from '@shared/types/tlsCerts'
import { kindColumnDefs } from '../../resourceConfig/kinds.renderer'
import { buildCreateTemplate } from '../../resourceConfig/manifestTemplates'
import { formatBytes, formatCores } from '../../format'
import { NodeMetricUsageBar } from '../Metrics/NodeMetricUsageBar'
import { UsageRequestCell } from '../Metrics/UsageRequestCell'
import { ProgressBar } from '../ui/ProgressBar'
import {
  ageResourceSorter,
  columnValueSorter,
  compareUsageRatio,
  statusSorter,
  type TableSortState
} from '../../utils/tableSort'
import { podMetricBasisValue } from '../../utils/podMetricBasis'
import { formatCpuCores } from '@shared/quantity'
import { readPaginationChange, useTablePagination } from '../../utils/tablePagination'
import {
  RESOURCE_TABLE_DETAIL_MIN_PX,
  RESOURCE_TABLE_LIST_MIN_PX
} from '../../constants/clusterSplitLimits'
import { ResizableTable, resetStoredTableWidths } from '../../utils/ResizableTable'
import { useTableColumnPrefs } from '../../utils/useTableColumnPrefs'
import { TableColumnPicker } from '../ui/TableColumnPicker'
import { ResourceTableToolbar } from './ResourceTableToolbar'
import { SavedViewsControl } from './SavedViewsControl'
import { ResourceDetailDrawer } from './ResourceDetailDrawer'
import { AgeCell } from './AgeCell'
import { StatusTag } from './StatusTag'
import { LiveRefreshControl } from './LiveRefreshControl'
import { useResourceWatchDisplayStore } from '../../stores/resourceWatchDisplayStore'
import { EmptyState, ErrorState } from './EmptyErrorStates'
import { ResourceDetailPanel } from './ResourceDetailPanel'
import { isWorkloadKind } from '@shared/types/workload'
import { ResourceRowActions } from './ResourceRowActions'
import { WorkloadResourceRowActions } from './WorkloadResourceRowActions'
import { columnUsesRichRender, renderNamespaceCell, renderResourceColumnCell } from './resourceColumnRender'
import { NodesOverviewPage } from '../Nodes/NodesOverviewPage'
import { TlsCertExpiryTag } from '../Certs/TlsCertExpiryTag'
import { NamespaceSelector } from '../Layout/NamespaceSelector'
import { useBottomPanel } from '../Layout/BottomPanelContext'
import { batchDeleteResources, confirmBatchDelete } from './batchDelete'
import { useClusterStore } from '../../stores/clusterStore'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { useSavedViewsStore } from '../../stores/savedViewsStore'
import { canUseSplitLayouts, useLayoutMode } from '../../hooks/useLayoutMode'
import { useStableCallback } from '../../hooks/useStableCallback'
import { OpenResourceInTabContext } from '../../workspace/workspaceContext'

interface ResourceTableProps {
  clusterId: string
  namespace: string
  kind: ResourceKind
  isActive: boolean
  /** Override cluster-wide namespace changes (e.g. per split pane). */
  onNamespaceChange?: (namespace: string) => void
}

const EMPTY_ITEMS: ResourceListItem[] = []

function applySortOrder(
  col: ColumnsType<ResourceListItem>[number],
  sortState: TableSortState
): ColumnsType<ResourceListItem>[number] {
  if (!col.key || !col.sorter || !sortState.columnKey) return col
  return { ...col, sortOrder: sortState.columnKey === col.key ? (sortState.order ?? null) : null }
}

export function ResourceTable({
  clusterId,
  namespace,
  kind,
  isActive,
  onNamespaceChange
}: ResourceTableProps): React.JSX.Element {
  const [search, setSearch] = useState('')
  const openInTab = useContext(OpenResourceInTabContext)
  const [tableLayoutEpoch, setTableLayoutEpoch] = useState(0)
  const [selectedItem, setSelectedItem] = useState<ResourceListItem | null>(null)
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([])
  const [sortState, setSortState] = useState<TableSortState>({})
  const queryClient = useQueryClient()
  const clearResourceFocus = useClusterStore((s) => s.clearResourceFocus)
  const setSelectedNamespace = useClusterStore((s) => s.setSelectedNamespace)
  const navigateToResource = useClusterStore((s) => s.navigateToResource)
  const resourceFocus = useClusterStore((s) => s.clusters.find((c) => c.id === clusterId)?.resourceFocus ?? null)
  const selectedResourceKind = useClusterStore(
    (s) => s.clusters.find((c) => c.id === clusterId)?.selectedResourceKind ?? null
  )
  const setResourceWatchDisplay = useResourceWatchDisplayStore((s) => s.setDisplay)
  const { pagination, setPagination, paginationProps } = useTablePagination([clusterId, namespace, kind, search])
  const pendingApply = useSavedViewsStore((s) => s.pendingApply)
  const clearPendingApply = useSavedViewsStore((s) => s.setPendingApply)
  const { openYamlEditor, openResourceDetail } = useBottomPanel()
  const resourceDetailPlacement = useDisplaySettingsStore((s) => s.resourceDetailPlacement)
  const layoutMode = useLayoutMode()
  const isNodesKind = kind === 'Nodes'
  const kindNeedsNamespace = isNamespaceScoped(kind)
  const isPodsKind = kind === 'Pods'
  const isHpaKind = kind === 'HorizontalPodAutoscalers'
  const isPvcsKind = kind === 'PersistentVolumeClaims'
  const isSecretsKind = kind === 'Secrets'
  // Width of the area this table lives in (the whole workspace, or one split pane). The side
  // detail panel needs room for both its minimum and the list's; below that it opens as a drawer.
  const [areaWidth, setAreaWidth] = useState<number | null>(null)
  const areaObserver = useRef<ResizeObserver | null>(null)
  const pageRef = useCallback((el: HTMLDivElement | null) => {
    areaObserver.current?.disconnect()
    areaObserver.current = null
    const area = el?.closest('.ml-split-pane-body, .resource-kind-tabs-content') ?? el?.parentElement
    if (!area) return
    const observer = new ResizeObserver(([entry]) => setAreaWidth(Math.round(entry.contentRect.width)))
    observer.observe(area)
    areaObserver.current = observer
  }, [])
  useEffect(() => () => areaObserver.current?.disconnect(), [])
  const roomForSidePanel =
    areaWidth == null || areaWidth >= RESOURCE_TABLE_LIST_MIN_PX + RESOURCE_TABLE_DETAIL_MIN_PX + 16
  const detailInSidebar =
    resourceDetailPlacement === 'right' && canUseSplitLayouts(layoutMode) && roomForSidePanel
  const detailInDrawer =
    resourceDetailPlacement === 'drawer' ||
    (resourceDetailPlacement === 'right' && (!canUseSplitLayouts(layoutMode) || !roomForSidePanel))
  const detailInBottom = resourceDetailPlacement === 'bottom'
  const listQueryKey = useMemo(
    () => ['resource-list', clusterId, kindNeedsNamespace ? namespace : 'ALL', kind],
    [clusterId, namespace, kind, kindNeedsNamespace]
  )
  const { data, isLoading, isError, error, refetch, isFetching, watchStatus } = useResourceList(
    clusterId,
    namespace,
    kind,
    isActive
  )
  const tableLoading = isLoading
  const { data: nodeMetrics } = useNodeMetrics(isNodesKind ? clusterId : null, isActive)
  // Pod usage lives in a per-pod store (see PodUsagePublisher below); the table only re-reads
  // it when sorted by a usage column, so metrics polls don't re-render every row.
  const podUsageScopeKey = podUsageScope(clusterId, podMetricsNamespace(namespace))
  const sortedByPodUsage =
    sortState.columnKey === 'cpu-metric' || sortState.columnKey === 'memory-metric'
  const podUsageVersion = usePodUsageVersion(podUsageScopeKey, isPodsKind && sortedByPodUsage)
  const hpaTargets = useHpaTargetUsage(isHpaKind ? clusterId : null, namespace, isActive && isHpaKind)
  const pvcMetricsByKey = usePvcTableMetrics(
    isPvcsKind ? clusterId : null,
    namespace,
    isActive && isPvcsKind
  )
  const { byKey: tlsCertsByKey } = useTlsCerts(isSecretsKind ? clusterId : null, isActive && isSecretsKind)

  function applyNamespaceChange(ns: string): void {
    if (onNamespaceChange) {
      onNamespaceChange(ns)
      return
    }
    setSelectedNamespace(clusterId, ns)
  }

  useEffect(() => {
    if (!pendingApply) return
    if (pendingApply.clusterId !== clusterId || pendingApply.kind !== kind) return
    setSearch(pendingApply.search)
    setSortState(pendingApply.sort ?? {})
    clearPendingApply(null)
  }, [pendingApply, clusterId, kind, clearPendingApply])

  useEffect(() => {
    setSelectedItem(null)
    setSelectedRowKeys([])
  }, [clusterId, namespace, kind])

  useEffect(() => {
    if (!isActive) {
      setResourceWatchDisplay(clusterId, null)
      return
    }
    if (kind !== selectedResourceKind) return
    setResourceWatchDisplay(clusterId, { kind, namespace, watchStatus, isError })
  }, [
    clusterId,
    namespace,
    kind,
    watchStatus,
    isError,
    isActive,
    selectedResourceKind,
    setResourceWatchDisplay
  ])

  const columns = useMemo<ColumnsType<ResourceListItem>>(() => {
    const columnActions = {
      onNamespaceFilter: (ns: string) => applyNamespaceChange(ns),
      onNavigateToNode: (nodeName: string) =>
        navigateToResource(clusterId, { kind: 'Nodes', namespace: '', name: nodeName })
    }

    const cols: ColumnsType<ResourceListItem> = [
      applySortOrder(
        {
          title: 'Name',
          dataIndex: 'name',
          key: 'name',
          sorter: (a, b) => a.name.localeCompare(b.name),
          ellipsis: true
        },
        sortState
      )
    ]
    if (showsNamespaceColumn(namespace) && isNamespaceScoped(kind)) {
      cols.push(
        applySortOrder(
          {
            title: 'Namespace',
            dataIndex: 'namespace',
            key: 'namespace',
            sorter: (a, b) => a.namespace.localeCompare(b.namespace),
            ellipsis: false,
            render: (_, item) => renderNamespaceCell(item.namespace, columnActions)
          },
          sortState
        )
      )
    }
    const hpaUsageFor = (item: ResourceListItem) => {
      const ns = item.namespace
      return hpaTargetUsage(
        item.columns.target ?? '',
        hpaTargets.pods.filter((pod) => pod.namespace === ns),
        hpaTargets.replicaSets.filter((replicaSet) => replicaSet.namespace === ns),
        hpaTargets.metrics
      )
    }

    for (const col of kindColumnDefs[kind] ?? []) {
      if (isHpaKind && col.key === 'usage') {
        cols.push(
          applySortOrder(
            {
              title: col.title,
              key: col.key,
              width: 240,
              sorter: (a, b, order) => {
                const left = hpaUsageFor(a)
                const right = hpaUsageFor(b)
                const byCpu = compareUsageRatio(
                  left.hasUsage ? left.cpuUsage : undefined,
                  left.cpuRequest,
                  right.hasUsage ? right.cpuUsage : undefined,
                  right.cpuRequest,
                  order
                )
                if (byCpu !== 0) return byCpu
                return compareUsageRatio(
                  left.hasUsage ? left.memoryUsage : undefined,
                  left.memoryRequest,
                  right.hasUsage ? right.memoryUsage : undefined,
                  right.memoryRequest,
                  order
                )
              },
              ellipsis: false,
              render: (_, item) => {
                const summed = hpaUsageFor(item)
                return (
                  <div className="ml-hpa-usage">
                    <div className="ml-hpa-usage-row">
                      <span className="ml-hpa-usage-label">CPU</span>
                      <UsageRequestCell
                        usage={summed.hasUsage ? summed.cpuUsage : undefined}
                        request={summed.cpuRequest}
                        formatUsage={formatCpuCores}
                        formatRequest={formatCpuCores}
                      />
                    </div>
                    <div className="ml-hpa-usage-row">
                      <span className="ml-hpa-usage-label">Memory</span>
                      <UsageRequestCell
                        usage={summed.hasUsage ? summed.memoryUsage : undefined}
                        request={summed.memoryRequest}
                        formatUsage={formatBytes}
                        formatRequest={formatBytes}
                      />
                    </div>
                  </div>
                )
              }
            },
            sortState
          )
        )
        continue
      }
      cols.push(
        applySortOrder(
          {
            title: col.title,
            key: col.key,
            sorter: columnValueSorter(col.key),
            ellipsis: !columnUsesRichRender(kind, col.key),
            render: (_, item) => renderResourceColumnCell(kind, col.key, item, columnActions)
          },
          sortState
        )
      )
      if (isPodsKind && col.key === 'containers') {
        cols.push(
          applySortOrder(
            {
              title: 'CPU',
              key: 'cpu-metric',
              width: 168,
              sorter: (a, b, order) => {
                const ca = getPodUsage(podUsageScopeKey, podMetricsKey(a.namespace, a.name))?.cpu
                const cb = getPodUsage(podUsageScopeKey, podMetricsKey(b.namespace, b.name))?.cpu
                return compareUsageRatio(ca, podMetricBasisValue(a.columns, 'cpu'), cb, podMetricBasisValue(b.columns, 'cpu'), order)
              },
              ellipsis: false,
              render: (_, item) => (
                <LivePodUsageCell
                  scope={podUsageScopeKey}
                  item={item}
                  metric="cpu"
                  clusterId={clusterId}
                  isActive={isActive}
                />
              )
            },
            sortState
          )
        )
        cols.push(
          applySortOrder(
            {
              title: 'Memory',
              key: 'memory-metric',
              width: 180,
              sorter: (a, b, order) => {
                const ma = getPodUsage(podUsageScopeKey, podMetricsKey(a.namespace, a.name))?.memory
                const mb = getPodUsage(podUsageScopeKey, podMetricsKey(b.namespace, b.name))?.memory
                return compareUsageRatio(
                  ma,
                  podMetricBasisValue(a.columns, 'memory'),
                  mb,
                  podMetricBasisValue(b.columns, 'memory'),
                  order
                )
              },
              ellipsis: false,
              render: (_, item) => (
                <LivePodUsageCell
                  scope={podUsageScopeKey}
                  item={item}
                  metric="memory"
                  clusterId={clusterId}
                  isActive={isActive}
                />
              )
            },
            sortState
          )
        )
      }
      if (isSecretsKind && col.key === 'type') {
        cols.push(
          applySortOrder(
            {
              title: 'Expires',
              key: 'tls-expires',
              width: 140,
              sorter: (a, b) => {
                const da = tlsCertsByKey.get(tlsCertKey(a.namespace, a.name))?.daysRemaining ?? 99999
                const db = tlsCertsByKey.get(tlsCertKey(b.namespace, b.name))?.daysRemaining ?? 99999
                return da - db
              },
              ellipsis: false,
              render: (_, item) => {
                const cert = tlsCertsByKey.get(tlsCertKey(item.namespace, item.name))
                return cert ? <TlsCertExpiryTag cert={cert} /> : '—'
              }
            },
            sortState
          )
        )
      }
      if (isPvcsKind && col.key === 'capacity') {
        cols.push(
          applySortOrder(
            {
              title: 'Usage',
              key: 'pvc-usage',
              width: 180,
              sorter: (a, b) => {
                const pa = pvcMetricsByKey.get(pvcMetricsKey(a.namespace, a.name))?.percent ?? -1
                const pb = pvcMetricsByKey.get(pvcMetricsKey(b.namespace, b.name))?.percent ?? -1
                return pa - pb
              },
              ellipsis: false,
              render: (_, item) => {
                const m = pvcMetricsByKey.get(pvcMetricsKey(item.namespace, item.name))
                if (!m || (m.percent === undefined && m.usedBytes === undefined)) return '—'
                return (
                  <div className="ml-node-metric-cell ml-node-metric-cell--table">
                    <ProgressBar label="" percent={m.percent} size="sm" />
                    <span className="ml-node-metric-cell-pct">
                      {m.percent !== undefined ? `${Math.round(m.percent)}%` : '—'}
                    </span>
                    <span className="ml-node-metric-cell-detail">
                      {m.usedBytes !== undefined && m.capacityBytes !== undefined
                        ? `${formatBytes(m.usedBytes)} / ${formatBytes(m.capacityBytes)}`
                        : '—'}
                    </span>
                  </div>
                )
              }
            },
            sortState
          )
        )
      }
    }
    if (isNodesKind) {
      cols.push(
        applySortOrder(
          {
            title: 'CPU',
            key: 'cpu-metric',
            width: 160,
            sorter: (a, b, order) => {
              const na = nodeMetrics?.nodes.find((n) => n.name === a.name)
              const nb = nodeMetrics?.nodes.find((n) => n.name === b.name)
              const basis = (cores: number | undefined, capacity: number | undefined): number =>
                cores && cores > 0 ? cores : capacity && capacity > 0 ? capacity : 0
              return compareUsageRatio(
                na?.cpuUsageCores,
                basis(na?.cpuAllocatableCores, na?.cpuCapacityCores),
                nb?.cpuUsageCores,
                basis(nb?.cpuAllocatableCores, nb?.cpuCapacityCores),
                order
              )
            },
            ellipsis: false,
            render: (_, item) => {
              const node = nodeMetrics?.nodes.find((n) => n.name === item.name)
              if (!nodeMetrics?.metricsAvailable || !node) return '-'
              return (
                <NodeMetricUsageBar
                  usage={node.cpuUsageCores}
                  allocatable={node.cpuAllocatableCores}
                  capacity={node.cpuCapacityCores}
                  formatValue={formatCores}
                  clusterId={clusterId}
                  nodeName={item.name}
                  metric="cpu"
                  isActive={isActive}
                  variant="table"
                />
              )
            }
          },
          sortState
        )
      )
      cols.push(
        applySortOrder(
          {
            title: 'Memory',
            key: 'memory-metric',
            width: 160,
            sorter: (a, b, order) => {
              const na = nodeMetrics?.nodes.find((n) => n.name === a.name)
              const nb = nodeMetrics?.nodes.find((n) => n.name === b.name)
              const basis = (bytes: number | undefined, capacity: number | undefined): number =>
                bytes && bytes > 0 ? bytes : capacity && capacity > 0 ? capacity : 0
              return compareUsageRatio(
                na?.memoryUsageBytes,
                basis(na?.memoryAllocatableBytes, na?.memoryCapacityBytes),
                nb?.memoryUsageBytes,
                basis(nb?.memoryAllocatableBytes, nb?.memoryCapacityBytes),
                order
              )
            },
            ellipsis: false,
            render: (_, item) => {
              const node = nodeMetrics?.nodes.find((n) => n.name === item.name)
              if (!nodeMetrics?.metricsAvailable || !node) return '-'
              return (
                <NodeMetricUsageBar
                  usage={node.memoryUsageBytes}
                  allocatable={node.memoryAllocatableBytes}
                  capacity={node.memoryCapacityBytes}
                  formatValue={formatBytes}
                  clusterId={clusterId}
                  nodeName={item.name}
                  metric="memory"
                  isActive={isActive}
                  variant="table"
                />
              )
            }
          },
          sortState
        )
      )
    }
    cols.push(
      applySortOrder(
        {
          title: 'Status',
          key: 'status',
          sorter: statusSorter,
          ellipsis: false,
          render: (_, item) => (
            <StatusTag text={item.statusText} color={item.statusColor} detail={item.statusDetail} />
          )
        },
        sortState
      )
    )
    cols.push(
      applySortOrder(
        {
          title: 'Age',
          key: 'age',
          sorter: ageResourceSorter,
          ellipsis: false,
          render: (_, item) => <AgeCell timestamp={item.ageTimestamp} />
        },
        sortState
      )
    )
    cols.push({
      title: '',
      key: 'actions',
      width: isWorkloadKind(kind) ? 96 : 56,
      ellipsis: false,
      render: (_, item) =>
        isWorkloadKind(kind) ? (
          <WorkloadResourceRowActions
            clusterId={clusterId}
            kind={kind}
            target={{ type: 'builtin', kind }}
            namespace={item.namespace}
            name={item.name}
            itemId={item.id}
            listQueryKey={listQueryKey}
          />
        ) : (
          <ResourceRowActions
            clusterId={clusterId}
            target={{ type: 'builtin', kind }}
            namespace={item.namespace}
            name={item.name}
            itemId={item.id}
            listQueryKey={listQueryKey}
          />
        )
    })
    return cols
  }, [
    kind,
    namespace,
    isNodesKind,
    isPodsKind,
    isHpaKind,
    hpaTargets,
    isPvcsKind,
    nodeMetrics,
    podUsageScopeKey,
    podUsageVersion,
    pvcMetricsByKey,
    tlsCertsByKey,
    isSecretsKind,
    clusterId,
    listQueryKey,
    sortState,
    isActive,
    onNamespaceChange,
    navigateToResource
  ])

  const allColumnKeys = useMemo(
    () => columns.map((c) => String(c.key ?? '')).filter(Boolean),
    [columns]
  )
  const tableKeyFull = `resource-list-${kind}`
  const { visibleKeys, prefs, toggleColumn, reorderColumns, resetColumns: resetColumnPrefs } = useTableColumnPrefs(tableKeyFull, allColumnKeys)
  const resetColumns = useCallback(() => {
    resetColumnPrefs()
    resetStoredTableWidths(tableKeyFull)
    setTableLayoutEpoch((epoch) => epoch + 1)
  }, [resetColumnPrefs, tableKeyFull])
  const visibleColumns = useMemo(
    () =>
      visibleKeys
        .map((key) => columns.find((c) => String(c.key) === key))
        .filter((c): c is (typeof columns)[number] => !!c),
    [columns, visibleKeys]
  )
  const columnPickerItems = useMemo(
    () =>
      [...prefs]
        .sort((a, b) => a.order - b.order)
        .map((p) => {
          const col = columns.find((c) => String(c.key) === p.key)
          return { key: p.key, title: typeof col?.title === 'string' ? col.title : p.key, visible: p.visible }
        })
        .filter((c) => c.key !== 'actions'),
    [prefs, columns]
  )

  const handleTableChange = useCallback<NonNullable<TableProps<ResourceListItem>['onChange']>>(
    (paginationConfig, _filters, sorter) => {
      setPagination(readPaginationChange(paginationConfig))
      const active = (Array.isArray(sorter) ? sorter[0] : sorter) as SorterResult<ResourceListItem>
      setSortState({
        columnKey: (active.columnKey as string) ?? active.field?.toString(),
        order: active.order ?? null
      })
    },
    [setPagination]
  )

  // Same array as long as the list and search are unchanged, so the Nodes page and its table
  // skip the re-render when a poll brings back identical data.
  const items = useMemo(
    () => ('items' in (data ?? {}) ? (data as { items: ResourceListItem[] }).items : EMPTY_ITEMS),
    [data]
  )
  const filtered = useMemo(
    () => (search ? items.filter((item) => item.name.toLowerCase().includes(search.toLowerCase())) : items),
    [items, search]
  )
  const liveSelectedItem = useMemo(() => {
    if (!selectedItem) return null
    return filtered.find((item) => item.id === selectedItem.id) ?? items.find((item) => item.id === selectedItem.id) ?? selectedItem
  }, [filtered, items, selectedItem])

  const selectResource = useStableCallback((item: ResourceListItem | null): void => {
    setSelectedItem(item)
    if (item && detailInBottom) {
      openResourceDetail({ clusterId, resourceKind: kind, namespace, item })
    }
  })

  useEffect(() => {
    if (!resourceFocus || resourceFocus.kind !== kind) return
    const match = filtered.find(
      (item) =>
        item.name === resourceFocus.name &&
        (!isNamespaceScoped(kind) || item.namespace === resourceFocus.namespace)
    )
    if (match) {
      setSelectedItem(match)
      if (detailInBottom) {
        openResourceDetail({ clusterId, resourceKind: kind, namespace, item: match })
      }
      clearResourceFocus(clusterId)
    }
  }, [resourceFocus, filtered, kind, clusterId, clearResourceFocus, detailInBottom, namespace, openResourceDetail])

  const selectedForDelete = useMemo(
    () => filtered.filter((item) => selectedRowKeys.includes(item.id)),
    [filtered, selectedRowKeys]
  )

  function handleBatchDelete(): void {
    if (selectedForDelete.length === 0) return
    confirmBatchDelete(kind, selectedForDelete, async () => {
      const result = await batchDeleteResources(
        queryClient,
        listQueryKey,
        clusterId,
        { type: 'builtin', kind },
        selectedForDelete
      )
      if (result.failed.length === 0) {
        setSelectedRowKeys([])
        if (selectedItem && selectedForDelete.some((i) => i.id === selectedItem.id)) {
          setSelectedItem(null)
        }
      }
      return result
    })
  }

  const nodesColumnPicker = useMemo(
    () => (
      <TableColumnPicker
        columns={columnPickerItems}
        onToggle={toggleColumn}
        onReorder={reorderColumns}
        onReset={resetColumns}
      />
    ),
    [columnPickerItems, toggleColumn, reorderColumns, resetColumns]
  )

  const nodesTableContent = (
    <NodesOverviewPage
      clusterId={clusterId}
      isActive={isActive}
      filtered={filtered}
      visibleColumns={visibleColumns}
      tableKey={tableKeyFull}
      tableLayoutEpoch={tableLayoutEpoch}
      tableLoading={tableLoading}
      selectedItem={selectedItem}
      selectedRowKeys={selectedRowKeys}
      onSelectItem={selectResource}
      onSelectRowKeys={setSelectedRowKeys}
      onTableChange={handleTableChange}
      paginationProps={paginationProps}
      tablePageSize={pagination.pageSize}
      nodeMetrics={nodeMetrics}
      columnPicker={nodesColumnPicker}
    />
  )

  if (isError) return <ErrorState message={error instanceof Error ? error.message : String(error)} onRetry={refetch} />
  if (data && 'error' in data) return <ErrorState message={data.error} onRetry={refetch} />

  const listPanel = (
      <div ref={pageRef} className={`ml-resource-page${isNodesKind ? ' ml-resource-page--nodes' : ''}`}>
      {isPodsKind ? (
        <PodUsagePublisher clusterId={clusterId} namespace={namespace} isActive={isActive} />
      ) : null}
      <ResourceTableToolbar
        leading={
          isNamespaceScoped(kind) ? (
            <NamespaceSelector
              clusterId={clusterId}
              value={namespace}
              onChange={applyNamespaceChange}
            />
          ) : null
        }
        search={
          <Input
            className="ml-resource-search ml-search-field"
            prefix={<Icon icon={Search} variant="micro" className="ml-search-field__icon" />}
            placeholder={`Search ${kind.toLowerCase()}…`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
          />
        }
        actions={
          <div className="ml-action-group ml-action-group--end ml-resource-toolbar-actions-primary">
            {selectedRowKeys.length > 0 ? (
              <button
                type="button"
                className="ml-btn ml-btn--ghost ml-btn--danger ml-action-control"
                onClick={handleBatchDelete}
              >
                <Icon icon={Trash2} variant="detail" />
                <span>Delete ({selectedRowKeys.length})</span>
              </button>
            ) : null}
            <button
              type="button"
              className="ml-btn ml-btn--ghost ml-action-control"
              onClick={() =>
                openYamlEditor({
                  title: `New ${kind}`,
                  clusterId,
                  mode: 'create',
                  namespace,
                  initialYaml: buildCreateTemplate(kind, namespace),
                  listQueryKey
                })
              }
            >
              <Icon icon={Plus} variant="detail" />
              <span>Create</span>
            </button>
            <LiveRefreshControl isFetching={isFetching} onManualRefresh={() => refetch()} />
            <SavedViewsControl
              clusterId={clusterId}
              kind={kind}
              namespace={namespace}
              search={search}
              sort={sortState}
              onApplyNamespace={applyNamespaceChange}
              onApplySearch={setSearch}
              onApplySort={setSortState}
            />
            {!isNodesKind ? (
              <TableColumnPicker
                columns={columnPickerItems}
                onToggle={toggleColumn}
                onReorder={reorderColumns}
                onReset={resetColumns}
              />
            ) : null}
          </div>
        }
      />
      <div className="ml-resource-page-body">
        {isNodesKind ? (
          nodesTableContent
        ) : (
          <>
            {!tableLoading && filtered.length === 0 ? (
              isNamespaceScoped(kind) && isNoNamespaceSelection(namespace) ? (
                <EmptyState
                  title="No namespace selected"
                  description="Choose one or more namespaces above, or All namespaces."
                />
              ) : (
                <EmptyState />
              )
            ) : (
              <ResizableTable
                tableKey={tableKeyFull}
                layoutEpoch={tableLayoutEpoch}
                loading={tableLoading}
                rowKey="id"
                columns={visibleColumns}
                dataSource={filtered}
                pagination={paginationProps(filtered.length)}
                size="middle"
                fitPageSize
                virtualScroll={filtered.length > 60}
                onChange={handleTableChange}
                rowSelection={{
                  selectedRowKeys,
                  onChange: (keys) => setSelectedRowKeys(keys as string[])
                }}
                onRow={(record) => ({
                  // In the tab workspace, Ctrl/⌘-click or middle-click opens the row in its own tab.
                  onClick: (e) => {
                    if (openInTab && (e.ctrlKey || e.metaKey)) {
                      openInTab({ kind, namespace: record.namespace ?? '', name: record.name })
                      return
                    }
                    selectResource(record)
                  },
                  onAuxClick: (e) => {
                    if (openInTab && e.button === 1) {
                      e.preventDefault()
                      openInTab({ kind, namespace: record.namespace ?? '', name: record.name })
                    }
                  }
                })}
              />
            )}
          </>
        )}
      </div>
    </div>
  )

  if (!detailInSidebar || !liveSelectedItem) {
    return (
      <div className="ml-resource-detail-host">
        <div className="ml-resource-detail-host__main">{listPanel}</div>
        {detailInDrawer && (
          <ResourceDetailDrawer
            open={!!liveSelectedItem}
            clusterId={clusterId}
            kind={kind}
            item={liveSelectedItem}
            isActive={isActive}
            listQueryKey={listQueryKey}
            onClose={() => setSelectedItem(null)}
          />
        )}
      </div>
    )
  }

  return (
    <Splitter style={{ height: '100%' }}>
      <Splitter.Panel defaultSize="58%" min={RESOURCE_TABLE_LIST_MIN_PX}>
        {listPanel}
      </Splitter.Panel>
      <Splitter.Panel defaultSize="42%" min={RESOURCE_TABLE_DETAIL_MIN_PX}>
        <ResourceDetailPanel
          clusterId={clusterId}
          kind={kind}
          item={liveSelectedItem}
          isActive={isActive}
          listQueryKey={listQueryKey}
          onClose={() => setSelectedItem(null)}
        />
      </Splitter.Panel>
    </Splitter>
  )
}
