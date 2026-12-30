import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Table } from 'antd'
import type { ColumnType, TableProps } from 'antd/es/table'
import { useTableSort } from './useTableSort'
import {
  paginationFitsPageSize
} from './tableLayout'

const STORAGE_PREFIX = 'ml-table-widths:'

export function resetStoredTableWidths(tableKey: string): void {
  try {
    localStorage.removeItem(`${STORAGE_PREFIX}${tableKey}`)
  } catch {
    // ignore
  }
}

function loadStoredWidths(tableKey: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${tableKey}`)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null) return {}
    return parsed as Record<string, number>
  } catch {
    return {}
  }
}

function storeWidths(tableKey: string, widths: Record<string, number>): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${tableKey}`, JSON.stringify(widths))
  } catch {
    // Quota or private mode — ignore.
  }
}

function columnKey<T>(col: ColumnType<T>): string | undefined {
  const key = col.key ?? col.dataIndex
  return key != null ? String(key) : undefined
}

function defaultColumnWidth(key: string, col: ColumnType<unknown>): number {
  if (typeof col.width === 'number') return col.width
  switch (key) {
    case 'name':
      return 220
    case 'namespace':
      return 140
    case 'containers':
      return 96
    case 'controlledBy':
      return 180
    case 'node':
      return 150
    case 'qos':
      return 88
    case 'restarts':
      return 88
    case 'ready':
      return 80
    case 'hosts':
      return 280
    case 'addresses':
      return 140
    case 'ingressClass':
      return 88
    case 'status':
      return 128
    case 'age':
      return 100
    case 'message':
      return 280
    case 'actions':
      return 56
    default:
      return 130
  }
}

/**
 * Narrowest a column may be dragged (or restored from storage). Usage bars need room for the bar
 * and the percentage; anything else may shrink to a sliver.
 */
function minColumnWidth(key: string): number {
  switch (key) {
    case 'cpu-metric':
    case 'memory-metric':
      return 120
    case 'name':
      return 120
    case 'restarts':
      return 64
    default:
      return 48
  }
}

type ResizableHeaderCellProps = React.ThHTMLAttributes<HTMLTableCellElement> & {
  width?: number
  onResize?: (width: number) => void
  onResizeEnd?: () => void
}

function ResizableHeaderCell({
  width,
  onResize,
  onResizeEnd,
  children,
  style,
  ...rest
}: ResizableHeaderCellProps): React.JSX.Element {
  if (!width || !onResize) {
    return (
      <th {...rest} style={style}>
        {children}
      </th>
    )
  }

  return (
    <th
      {...rest}
      style={{
        ...style,
        position: 'relative',
        width,
        minWidth: width,
        maxWidth: width,
        userSelect: 'none'
      }}
    >
      {children}
      <span
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize column"
        className="ml-table-col-resize-handle"
        // A drag ends in a click on the header, which would turn the column's sort around.
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => {
          e.preventDefault()
          e.stopPropagation()
          const startX = e.clientX
          const startWidth = width
          const onMove = (ev: MouseEvent): void => {
            onResize(Math.max(48, startWidth + ev.clientX - startX))
          }
          const onUp = (): void => {
            document.removeEventListener('mousemove', onMove)
            document.removeEventListener('mouseup', onUp)
            document.body.style.cursor = ''
            document.body.style.userSelect = ''
            onResizeEnd?.()
          }
          document.body.style.cursor = 'col-resize'
          document.body.style.userSelect = 'none'
          document.addEventListener('mousemove', onMove)
          document.addEventListener('mouseup', onUp)
        }}
      />
    </th>
  )
}

function buildWidthsForColumns<T extends object>(
  tableKey: string,
  columns: ColumnType<T>[]
): Record<string, number> {
  const stored = loadStoredWidths(tableKey)
  const next: Record<string, number> = {}
  for (const col of columns) {
    const key = columnKey(col)
    if (!key) continue
    next[key] = Math.max(
      minColumnWidth(key),
      stored[key] ?? defaultColumnWidth(key, col as ColumnType<unknown>)
    )
  }
  return next
}

function columnsSignature<T extends object>(columns: ColumnType<T>[]): string {
  return columns.map((col) => columnKey(col) ?? '').join('\x1f')
}

function useResizableColumns<T extends object>(
  tableKey: string,
  columns: ColumnType<T>[],
  enabled: boolean,
  extraScrollWidth = 0,
  layoutEpoch = 0
): {
  columns: ColumnType<T>[]
  components: TableProps<T>['components']
  scroll: TableProps<T>['scroll']
} {
  const [widths, setWidths] = useState<Record<string, number>>(() =>
    buildWidthsForColumns(tableKey, columns)
  )
  const widthsRef = useRef(widths)
  widthsRef.current = widths

  const columnSig = columnsSignature(columns)

  useEffect(() => {
    setWidths(buildWidthsForColumns(tableKey, columns))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- columns captured via signature
  }, [tableKey, columnSig, layoutEpoch])

  const persist = useCallback(() => {
    storeWidths(tableKey, widthsRef.current)
  }, [tableKey])

  const resizedColumns = useMemo(() => {
    if (!enabled) return columns
    return columns.map((col) => {
      const key = columnKey(col)
      if (!key) return col
      const width = widths[key] ?? defaultColumnWidth(key, col as ColumnType<unknown>)
      return {
        ...col,
        width,
        ellipsis: col.ellipsis ?? true,
        onCell: () =>
          col.ellipsis === false
            ? { className: 'ml-table-cell--rich' }
            : { className: 'ml-table-cell--text' },
        // Keeps what the column asked for on its header (a sort click, say) beside the resize props.
        onHeaderCell: (...args: unknown[]) => ({
          ...((col.onHeaderCell as ((...a: unknown[]) => object) | undefined)?.(...args) ?? {}),
          width,
          onResize: (nextWidth: number) => {
            setWidths((prev) => ({ ...prev, [key]: Math.max(minColumnWidth(key), nextWidth) }))
          },
          onResizeEnd: persist
        })
      }
    })
  }, [columns, enabled, widths, persist])

  const scroll = useMemo<TableProps<T>['scroll']>(() => {
    if (!enabled) return undefined
    const totalWidth =
      resizedColumns.reduce((sum, col) => sum + ((col.width as number) ?? 130), 0) + extraScrollWidth
    return { x: totalWidth }
  }, [enabled, resizedColumns, extraScrollWidth])

  const components = useMemo<TableProps<T>['components']>(
    () =>
      enabled
        ? {
            header: {
              cell: ResizableHeaderCell
            }
          }
        : undefined,
    [enabled]
  )

  return { columns: resizedColumns, components, scroll }
}

export type ResizableTableProps<T extends object> = TableProps<T> & {
  /** Unique key for persisting column widths in localStorage. */
  tableKey: string
  /** Bumps when column layout is reset so widths reload from storage. */
  layoutEpoch?: number
  /** Set false for tiny inline tables where resize is not useful. */
  resizable?: boolean
  /** Enable virtual scrolling for large lists. */
  virtualScroll?: boolean
  /** Grow table body to show all rows on the current page (no inner scroll). */
  fitPageSize?: boolean
  /**
   * Remember this table's sort under a scope (a cluster id) and allow locked, stacked sort levels.
   * Leave it out when the caller already runs `useTableSort` itself, or wants Ant Design's own sort.
   */
  sortScope?: string
}

const SELECTION_COLUMN_WIDTH = 48
const TABLE_HEADER_HEIGHT = 41
const TABLE_PAGINATION_HEIGHT = 56

export function ResizableTable<T extends object>({
  tableKey,
  layoutEpoch = 0,
  columns: columnsProp,
  resizable = true,
  virtualScroll = false,
  fitPageSize: fitPageSizeProp,
  sortScope,
  scroll: scrollProp,
  components: componentsProp,
  tableLayout,
  rowSelection,
  pagination,
  dataSource: dataSourceProp,
  loading,
  size = 'middle',
  ...rest
}: ResizableTableProps<T>): React.JSX.Element {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [bodyHeight, setBodyHeight] = useState<number | undefined>()
  const sorted = useTableSort<T>(sortScope, tableKey, columnsProp as ColumnType<T>[] | undefined, dataSourceProp)
  const columns = sorted.columns
  const dataSource = sorted.rows

  const fitPageSize =
    fitPageSizeProp ??
    (hasPaginationCandidate(pagination) && paginationFitsPageSize(pagination as TableProps<T>['pagination']))

  function hasPaginationCandidate(
    value: TableProps<T>['pagination']
  ): value is Exclude<TableProps<T>['pagination'], false | undefined> {
    return value !== false && value != null
  }

  const selectionWidth = rowSelection
    ? typeof rowSelection.columnWidth === 'number'
      ? rowSelection.columnWidth
      : SELECTION_COLUMN_WIDTH
    : 0

  const { columns: resizedColumns, components, scroll } = useResizableColumns(
    tableKey,
    (columns ?? []) as ColumnType<T>[],
    resizable,
    selectionWidth,
    layoutEpoch
  )

  const columnSig = columnsSignature((columns ?? []) as ColumnType<T>[])
  const dataLength = Array.isArray(dataSource) ? dataSource.length : 0
  const tableInstanceKey = `${tableKey}:${layoutEpoch}:${columnSig}`
  const hasPagination = pagination !== false && pagination != null

  useEffect(() => {
    if (fitPageSize) {
      // Grow with current page rows; Ant pagination already limits rendered rows.
      setBodyHeight(undefined)
      return
    }

    const el = wrapRef.current
    if (!el) return

    const measure = (): void => {
      const paginationEl = el.querySelector('.ant-table-pagination') as HTMLElement | null
      const reservedPagination = hasPagination
        ? Math.max(paginationEl?.offsetHeight ?? 0, TABLE_PAGINATION_HEIGHT)
        : 0
      const next = Math.max(120, el.clientHeight - TABLE_HEADER_HEIGHT - reservedPagination)
      setBodyHeight((prev) => (prev === next ? prev : next))
    }

    measure()
    const raf = window.requestAnimationFrame(measure)

    const ro = new ResizeObserver(measure)
    ro.observe(el)
    const paginationEl = el.querySelector('.ant-table-pagination')
    if (paginationEl) ro.observe(paginationEl)

    return () => {
      window.cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [fitPageSize, pagination, columnSig, dataLength, tableKey, layoutEpoch, hasPagination])

  const mergedScroll = useMemo<TableProps<T>['scroll']>(() => {
    const base: NonNullable<TableProps<T>['scroll']> = {
      ...(resizable && scroll ? scroll : {}),
      ...(scrollProp ?? {})
    }

    if (fitPageSize) {
      const next = { ...base }
      if (scrollProp?.y == null) {
        delete next.y
      }
      return Object.keys(next).length > 0 ? next : undefined
    }

    const shouldSetY = bodyHeight != null && resizable && Boolean(scroll) && scrollProp?.y == null
    if (shouldSetY) {
      return { ...base, y: bodyHeight }
    }
    return Object.keys(base).length > 0 ? base : scrollProp
  }, [resizable, scroll, scrollProp, bodyHeight, fitPageSize])

  const rowCount = dataLength
  const useVirtual = !fitPageSize && virtualScroll && rowCount > 100
  const finalScroll = useVirtual ? { ...mergedScroll, y: mergedScroll?.y ?? bodyHeight ?? 520 } : mergedScroll

  const mergedRowSelection = rowSelection
    ? { ...rowSelection, columnWidth: rowSelection.columnWidth ?? SELECTION_COLUMN_WIDTH }
    : undefined

  const mergedComponents =
    resizable && components
      ? {
          ...componentsProp,
          header: {
            ...componentsProp?.header,
            cell: ResizableHeaderCell
          }
        }
      : componentsProp

  const mergedLoading =
    loading === true ? { spinning: true, size: 'large' as const } : loading

  return (
    <div
      ref={wrapRef}
      className={`ml-table-wrap${fitPageSize ? ' ml-table-wrap--fit-page' : ''}`}
    >
      <Table<T>
        key={tableInstanceKey}
        {...rest}
        size={size}
        dataSource={dataSource}
        loading={mergedLoading}
        rowSelection={mergedRowSelection}
        pagination={pagination}
        className={`ml-table${rest.className ? ` ${rest.className}` : ''}`}
        columns={resizable ? resizedColumns : columns}
        components={mergedComponents}
        scroll={finalScroll}
        // Fit-page tables grow with their rows and the page body scrolls instead, so without a
        // sticky header the column titles scroll away and rows slide under the toolbar.
        sticky={
          rest.sticky ??
          (fitPageSize
            ? {
                getContainer: () =>
                  (wrapRef.current?.closest('.ml-resource-page-body') as HTMLElement | null) ??
                  window
              }
            : undefined)
        }
        virtual={useVirtual}
        tableLayout={resizable ? (tableLayout ?? 'fixed') : tableLayout}
      />
    </div>
  )
}
