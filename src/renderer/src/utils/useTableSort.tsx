import { useCallback, useMemo } from 'react'
import { Tooltip } from 'antd'
import type { ColumnType } from 'antd/es/table'
import { ArrowDown, ArrowUp, ChevronsUpDown, Lock, LockOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../components/ui/Icon'
import { tableSortKey, useTableSortStore } from '../stores/tableSortStore'
import {
  arrangeSortLevels,
  canLockSort,
  leadingLockCount,
  nextSortSpecs,
  sortRows,
  toggleSortLock,
  type RowComparator,
  type SortSpec
} from './tableSort'

const NO_SPECS: SortSpec[] = []

function keyOf<T>(col: ColumnType<T>): string | undefined {
  const key = col.key ?? col.dataIndex
  return key != null ? String(key) : undefined
}

function comparatorOf<T>(col: ColumnType<T>): RowComparator<T> | undefined {
  const { sorter } = col
  if (typeof sorter === 'function') return sorter as RowComparator<T>
  if (sorter && typeof sorter === 'object' && typeof sorter.compare === 'function') {
    return sorter.compare as RowComparator<T>
  }
  return undefined
}

/** A table's remembered sort levels, without taking the table over. */
export function useTableSortSpecs(scope: string | null | undefined, tableKey: string): SortSpec[] {
  return useTableSortStore((state) => (scope ? state.byTable[tableSortKey(scope, tableKey)] : undefined)) ?? NO_SPECS
}

interface SortHeaderProps {
  label: React.ReactNode
  spec: SortSpec | null
  /** 1-based place among the levels; shown only when there is more than one. */
  rank: number | null
  lockable: boolean
  onToggleLock: () => void
}

function SortHeader({ label, spec, rank, lockable, onToggleLock }: SortHeaderProps): React.JSX.Element {
  const { t } = useTranslation()
  const lockLabel = t(spec?.locked ? 'tableSort.unlock' : 'tableSort.lock')
  return (
    <span className="ml-th-sort__inner">
      <span className="ml-th-sort__label">{label}</span>
      <span className="ml-th-sort__mark" aria-hidden>
        {rank ? <span className="ml-th-sort__rank">{rank}</span> : null}
        <Icon icon={spec ? (spec.order === 'ascend' ? ArrowUp : ArrowDown) : ChevronsUpDown} variant="micro" />
      </span>
      {spec && (spec.locked || lockable) ? (
        <Tooltip title={spec.locked ? lockLabel : t('tableSort.lockHint')} mouseEnterDelay={0.4}>
          <button
            type="button"
            className="ml-th-sort__lock"
            aria-pressed={Boolean(spec.locked)}
            aria-label={lockLabel}
            // The header cell sorts on click and on Enter/Space; the lock must not also do that.
            onClick={(event) => {
              event.stopPropagation()
              onToggleLock()
            }}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Icon icon={spec.locked ? Lock : LockOpen} variant="micro" />
          </button>
        </Tooltip>
      ) : null}
    </span>
  )
}

export interface TableSortResult<T> {
  columns: ColumnType<T>[] | undefined
  rows: readonly T[] | undefined
  /** This table's levels as they are kept: the free one first (levels of hidden columns left out). */
  specs: SortSpec[]
  setSpecs: (specs: SortSpec[]) => void
}

/**
 * Takes a table's sort over from Ant Design so it can be remembered per scope (a cluster) and
 * stacked: a sorted column can be locked, and the next column picked sorts within it (or ahead of
 * it, when the locked column's values are nearly all different).
 *
 * Columns with a compare function lose their `sorter` and get a header that shows the level,
 * its direction and the lock; `rows` come back already sorted. With no `scope` it changes nothing.
 */
export function useTableSort<T extends object>(
  scope: string | null | undefined,
  tableKey: string,
  columns: ColumnType<T>[] | undefined,
  rows: readonly T[] | undefined
): TableSortResult<T> {
  const storeKey = scope ? tableSortKey(scope, tableKey) : null
  const stored = useTableSortStore((state) => (storeKey ? state.byTable[storeKey] : undefined))
  const writeSpecs = useTableSortStore((state) => state.setSpecs)

  const comparators = useMemo(() => {
    const map: Record<string, RowComparator<T> | undefined> = {}
    for (const col of columns ?? []) {
      const key = keyOf(col)
      const compare = comparatorOf(col)
      if (key && compare) map[key] = compare
    }
    return map
  }, [columns])

  // A table nobody has sorted yet starts from the column that declares a default order.
  const defaults = useMemo(() => {
    const first = (columns ?? []).find((col) => col.defaultSortOrder && keyOf(col) && comparatorOf(col))
    return first ? [{ columnKey: keyOf(first) as string, order: first.defaultSortOrder as SortSpec['order'] }] : NO_SPECS
  }, [columns])

  // A level whose column is hidden stays remembered but sorts nothing until the column is back.
  const specs = useMemo(
    () => (stored ?? defaults).filter((spec) => comparators[spec.columnKey]),
    [stored, defaults, comparators]
  )

  const setSpecs = useCallback(
    (next: SortSpec[]) => {
      if (storeKey) writeSpecs(storeKey, next)
    },
    [storeKey, writeSpecs]
  )

  // The order the levels sort in follows the rows; a number keeps it from changing with every update.
  const lockedAhead = useMemo(
    () => (storeKey && rows ? leadingLockCount(rows, specs, comparators) : 0),
    [storeKey, rows, specs, comparators]
  )
  const levels = useMemo(() => arrangeSortLevels(specs, lockedAhead), [specs, lockedAhead])

  const sortedColumns = useMemo(() => {
    if (!storeKey || !columns) return columns
    return columns.map((col) => {
      const key = keyOf(col)
      if (!key || !comparators[key]) return col
      const index = levels.findIndex((spec) => spec.columnKey === key)
      const spec = index >= 0 ? levels[index] : null
      const sortByThis = (): void => setSpecs(nextSortSpecs(specs, key))
      const {
        sorter: _sorter,
        sortOrder: _sortOrder,
        defaultSortOrder: _defaultSortOrder,
        sortDirections: _sortDirections,
        showSorterTooltip: _showSorterTooltip,
        ...rest
      } = col
      const next: ColumnType<T> = {
        ...rest,
        title: (
          <SortHeader
            label={typeof col.title === 'function' ? col.title({}) : col.title}
            spec={spec}
            rank={spec && levels.length > 1 ? index + 1 : null}
            lockable={canLockSort(specs, key)}
            onToggleLock={() => setSpecs(toggleSortLock(specs, key))}
          />
        ),
        onHeaderCell: (...args: unknown[]) => ({
          ...((col.onHeaderCell as ((...a: unknown[]) => object) | undefined)?.(...args) ?? {}),
          className: `ml-th-sort${spec ? ' is-sorted' : ''}${spec?.locked ? ' is-locked' : ''}`,
          tabIndex: 0,
          'aria-sort': spec ? (spec.order === 'ascend' ? 'ascending' : 'descending') : 'none',
          onClick: sortByThis,
          onKeyDown: (event: React.KeyboardEvent) => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            sortByThis()
          }
        })
      }
      return next
    })
  }, [storeKey, columns, comparators, specs, levels, setSpecs])

  const sortedRows = useMemo(
    () => (storeKey && rows ? sortRows(rows, levels, comparators) : rows),
    [storeKey, rows, levels, comparators]
  )

  return { columns: sortedColumns, rows: sortedRows, specs, setSpecs }
}
