import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Input, Splitter } from 'antd'
import { Plus, Search, Trash2 } from 'lucide-react'
import { Icon } from '../ui/Icon'
import { useQueryClient } from '@tanstack/react-query'
import type { ColumnsType, TableProps } from 'antd/es/table'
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
import { ageResourceSorter, columnValueSorter, compareUsageRatio, statusSorter } from '../../utils/tableSort'
import { useTableSort, useTableSortSpecs } from '../../utils/useTableSort'
import { tableSortKey, useTableSortStore } from '../../stores/tableSortStore'
import { podMetricBasisValue } from '../../utils/podMetricBasis'
import { formatCpuCores } from '@shared/quantity'
import { readPaginationChange, useTablePagination } from '../../utils/tablePagination'
import { useTablePageSizeStore } from '../../stores/tablePageSizeStore'
import {
  RESOURCE_TABLE_DETAIL_MIN_PX,
  RESOURCE_TABLE_LIST_MIN_PX,
  hasRoomForSidePanel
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

export function ResourceTable({
  clusterId,
  namespace,
  kind,
  isActive,
  onNamespaceChange
}: ResourceTableProps): React.JSX.Element {
  // Sort and search live outside the component, per cluster and kind: the table is rebuilt when the
  // cluster changes, and both have to be there again on the way back.
  const tableKeyFull = `resource-list-${kind}`
  const tableStateKey = tableSortKey(clusterId, tableKeyFull)
  const search = useTableSortStore((s) => s.searchByTable[tableStateKey] ?? '')
  const writeSearch = useTableSortStore((s) => s.setSearch)
  const setSearch = useCallback((value: string) => writeSearch(tableStateKey, value), [writeSearch, tableStateKey])
  const sortSpecs = useTableSortSpecs(clusterId, tableKeyFull)
  const writeSortSpecs = useTableSortStore((s) => s.setSpecs)
  const sortSignature = sortSpecs.map((spec) => `${spec.columnKey}:${spec.order}`).join('|')
  const openInTab = useContext(OpenResourceInTabContext)
  const [tableLayoutEpoch, setTableLayoutEpoch] = useState(0)
  const [selectedItem, setSelectedItem] = useState<ResourceListItem | null>(null)
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([])
  const queryClient = useQueryClient()
  const clearResourceFocus = useClusterStore((s) => s.clearResourceFocus)
  const setSelectedNamespace = useClusterStore((s) => s.setSelectedNamespace)
  const navigateToResource = useClusterStore((s) => s.navigateToResource)
  const resourceFocus = useClusterStore((s) => s.clusters.find((c) => c.id === clusterId)?.resourceFocus ?? null)
  const selectedResourceKind = useClusterStore(
    (s) => s.clusters.find((c) => c.id === clusterId)?.selectedResourceKind ?? null
  )
  const setResourceWatchDisplay = useResourceWatchDisplayStore((s) => s.setDisplay)
  // The Nodes table has its own default: it shares a dashboard with other widgets.
  const nodesPageSize = useTablePageSizeStore((s) => s.nodesPageSize)
  const { pagination, setPagination, paginationProps } = useTablePagination(
    [clusterId, namespace, kind, search, sortSignature],
    kind === 'Nodes' ? { defaultPageSize: nodesPageSize } : undefined
  )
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
  // Whether the area this table lives in (the whole workspace, or one split pane) is wide enough
  // for the side detail panel: it needs room for both its minimum and the list's; below that it
  // opens as a drawer. Kept as the answer, not the width: the width changes on every pixel of a
  // resize and once right after mounting, and each change rebuilt the whole list.
  const [roomForSidePanel, setRoomForSidePanel] = useState(true)
  const areaObserver = useRef<ResizeObserver | null>(null)
  const pageRef = useCallback((el: HTMLDivElement | null) => {
    areaObserver.current?.disconnect()
    areaObserver.current = null
    const area = el?.closest('.ml-split-pane-body, .resource-kind-tabs-content') ?? el?.parentElement
    if (!area) return
    const observer = new ResizeObserver(([entry]) =>
      setRoomForSidePanel(hasRoomForSidePanel(Math.round(entry.contentRect.width)))
    )
    observer.observe(area)
    areaObserver.current = observer
  }, [])
  useEffect(() => () => areaObserver.current?.disconnect(), [])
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
  const sortedByPodUsage = sortSpecs.some(
    (spec) => spec.columnKey === 'cpu-metric' || spec.columnKey === 'memory-metric'
  )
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
    writeSortSpecs(tableStateKey, pendingApply.sort)
    clearPendingApply(null)
  }, [pendingApply, clusterId, kind, clearPendingApply, setSearch, writeSortSpecs, tableStateKey])

  useEffect(() => {
    setSelectedItem(null)
    // Keeps the empty list it already has: a new one on mount built the whole table a second time.
    setSelectedRowKeys((prev) => (prev.length === 0 ? prev : []))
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
      {
        title: 'Name',
        dataIndex: 'name',
        key: 'name',
        sorter: (a, b) => a.name.localeCompare(b.name),
        ellipsis: true
      }
    ]
    if (showsNamespaceColumn(namespace) && isNamespaceScoped(kind)) {
      cols.push(
        {
          title: 'Namespace',
          dataIndex: 'namespace',
          key: 'namespace',
          sorter: (a, b) => a.namespace.localeCompare(b.namespace),
          ellipsis: false,
          render: (_, item) => renderNamespaceCell(item.namespace, columnActions)
        }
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
          }
        )
        continue
      }
      cols.push(
        {
          title: col.title,
          key: col.key,
          sorter: columnValueSorter(col.key),
          ellipsis: !columnUsesRichRender(kind, col.key),
          render: (_, item) => renderResourceColumnCell(kind, col.key, item, columnActions)
        }
      )
      if (isPodsKind && col.key === 'containers') {
        cols.push(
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
          }
        )
        cols.push(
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
          }
        )
      }
      if (isSecretsKind && col.key === 'type') {
        cols.push(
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
          }
        )
      }
      if (isPvcsKind && col.key === 'capacity') {
        cols.push(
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
          }
        )
      }
    }
    if (isNodesKind) {
      cols.push(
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
        }
      )
      cols.push(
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
        }
      )
    }
    cols.push(
      {
        title: 'Status',
        key: 'status',
        sorter: statusSorter,
        ellipsis: false,
        render: (_, item) => (
          <StatusTag text={item.statusText} color={item.statusColor} detail={item.statusDetail} />
        )
      }
    )
    cols.push(
      {
        title: 'Age',
        key: 'age',
        sorter: ageResourceSorter,
        ellipsis: false,
        render: (_, item) => <AgeCell timestamp={item.ageTimestamp} />
      }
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
    isActive,
    onNamespaceChange,
    navigateToResource
  ])

  const allColumnKeys = useMemo(
    () => columns.map((c) => String(c.key ?? '')).filter(Boolean),
    [columns]
  )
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

  // Sorting no longer goes through Ant Design (see useTableSort), so this only hears page changes.
  const handleTableChange = useCallback<NonNullable<TableProps<ResourceListItem>['onChange']>>(
    (paginationConfig) => setPagination(readPaginationChange(paginationConfig)),
    [setPagination]
  )

  // Same array as long as the list and search are unchanged, so the Nodes page and its table
  // skip the re-render when a poll brings back identical data.
  const items = useMemo(
    () => ('items' in (data ?? {}) ? (data as { items: ResourceListItem[] }).items : EMPTY_ITEMS),
    [data]
  )
  const matching = useMemo(
    () => (search ? items.filter((item) => item.name.toLowerCase().includes(search.toLowerCase())) : items),
    [items, search]
  )
  const sort = useTableSort<ResourceListItem>(clusterId, tableKeyFull, visibleColumns, matching)
  const tableColumns = sort.columns as ColumnsType<ResourceListItem>
  const filtered = sort.rows as ResourceListItem[]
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

  const canOpenInTab = openInTab != null
  const openRowInTab = useStableCallback((record: ResourceListItem): void => {
    openInTab?.({ kind, namespace: record.namespace ?? '', name: record.name })
  })
  // One element for as long as what the rows show is the same. This component renders again for
  // things no row reads (the live watch connecting, twice right after it opens), and a new element
  // each time rebuilt every row and cell.
  const listTable = useMemo(
    () => (
      <ResizableTable
        tableKey={tableKeyFull}
        layoutEpoch={tableLayoutEpoch}
        loading={tableLoading}
        rowKey="id"
        columns={tableColumns}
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
            if (canOpenInTab && (e.ctrlKey || e.metaKey)) {
              openRowInTab(record)
              return
            }
            selectResource(record)
          },
          onAuxClick: (e) => {
            if (canOpenInTab && e.button === 1) {
              e.preventDefault()
              openRowInTab(record)
            }
          }
        })}
      />
    ),
    [
      tableKeyFull,
      tableLayoutEpoch,
      tableLoading,
      tableColumns,
      filtered,
      paginationProps,
      handleTableChange,
      selectedRowKeys,
      canOpenInTab,
      openRowInTab,
      selectResource
    ]
  )

  const nodesTableContent = (
    <NodesOverviewPage
      clusterId={clusterId}
      isActive={isActive}
      filtered={filtered}
      visibleColumns={tableColumns}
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
              sort={sort.specs}
              onApplyNamespace={applyNamespaceChange}
              onApplySearch={setSearch}
              onApplySort={sort.setSpecs}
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
              listTable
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
