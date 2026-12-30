import type { ResourceListItem } from '@shared/types/resource'

/** Parse an ISO / Date-like timestamp to epoch ms, or null if missing/invalid. */
export function ageTimestampMs(value: string | null | undefined): number | null {
  if (value == null || value === '') return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

/**
 * Compare creation timestamps for an Age column.
 * Ascend = younger first (smaller age), descend = older first.
 * Never returns NaN (which makes Array.sort scramble rows).
 */
export function compareAgeTimestamps(
  a: string | null | undefined,
  b: string | null | undefined,
  order?: SortOrder | null
): number {
  const ta = ageTimestampMs(a)
  const tb = ageTimestampMs(b)
  if (ta === null && tb === null) return 0
  // Missing ages sink to the bottom in both directions: the caller negates a descending result,
  // so the sign is turned first to survive that.
  const sink = order === 'descend' ? -1 : 1
  if (ta === null) return sink
  if (tb === null) return -sink
  // Younger (larger timestamp) first on ascend → tb - ta.
  return tb - ta
}

/** Stable Age sorter for resource rows — ties break on namespace then name. */
export function ageResourceSorter(
  a: ResourceListItem,
  b: ResourceListItem,
  order?: SortOrder | null
): number {
  const byAge = compareAgeTimestamps(a.ageTimestamp, b.ageTimestamp, order)
  if (byAge !== 0) return byAge
  const byNs = (a.namespace ?? '').localeCompare(b.namespace ?? '', undefined, { sensitivity: 'base' })
  if (byNs !== 0) return byNs
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
}

function parseFraction(value: string): { num: number; den: number } {
  const match = value.trim().match(/^(\d+)\s*\/\s*(\d+)$/)
  if (!match) return { num: 0, den: 0 }
  return { num: Number(match[1]), den: Number(match[2]) }
}

/** Ascend = lowest ready ratio first (0/3 before 2/3 before 3/3). */
export function compareFractionStrings(a: string, b: string): number {
  const fa = parseFraction(a)
  const fb = parseFraction(b)
  const ratioA = fa.den > 0 ? fa.num / fa.den : 0
  const ratioB = fb.den > 0 ? fb.num / fb.den : 0
  if (ratioA !== ratioB) return ratioA - ratioB
  if (fa.num !== fb.num) return fa.num - fb.num
  return fa.den - fb.den
}

export function compareText(a: string | null | undefined, b: string | null | undefined): number {
  return (a ?? '').localeCompare(b ?? '', undefined, { numeric: true, sensitivity: 'base' })
}

/**
 * Numeric compare that keeps missing values at the bottom in both directions.
 * Ant Design negates the result when the order is descend, so the missing-row
 * sign is flipped first to survive that.
 */
export function compareOptionalNumber(
  a: number | null | undefined,
  b: number | null | undefined,
  order?: 'ascend' | 'descend' | null
): number {
  const aOk = a != null && Number.isFinite(a)
  const bOk = b != null && Number.isFinite(b)
  if (aOk && bOk) return a - b
  if (!aOk && !bOk) return 0
  const sink = order === 'descend' ? -1 : 1
  return aOk ? -sink : sink
}

/**
 * Sort a usage/request (or usage/allocatable) cell the way it is drawn:
 * the percent bar first, then absolute usage when the percents match.
 * Rows with no usage stay at the bottom.
 */
export function compareUsageRatio(
  aUsage: number | null | undefined,
  aBasis: number | null | undefined,
  bUsage: number | null | undefined,
  bBasis: number | null | undefined,
  order?: 'ascend' | 'descend' | null
): number {
  const ratio = (usage: number | null | undefined, basis: number | null | undefined): number | null => {
    if (usage == null || !Number.isFinite(usage)) return null
    if (basis != null && basis > 0 && Number.isFinite(basis)) return usage / basis
    return null
  }
  const byRatio = compareOptionalNumber(ratio(aUsage, aBasis), ratio(bUsage, bBasis), order)
  if (byRatio !== 0) return byRatio
  const finite = (value: number | null | undefined): number | null =>
    value != null && Number.isFinite(value) ? value : null
  return compareOptionalNumber(finite(aUsage), finite(bUsage), order)
}

export function compareNumericStrings(a: string, b: string): number {
  const na = Number.parseFloat(a.replace(/[^\d.-]/g, ''))
  const nb = Number.parseFloat(b.replace(/[^\d.-]/g, ''))
  const va = Number.isFinite(na) ? na : 0
  const vb = Number.isFinite(nb) ? nb : 0
  return va - vb
}

function parseStorageBytes(value: string): number {
  const trimmed = value.trim()
  const match = trimmed.match(/^([\d.]+)\s*(Ti|Gi|Mi|Ki)?B?$/i)
  if (!match) return compareNumericStrings(trimmed, '0')
  const amount = Number.parseFloat(match[1])
  const unit = (match[2] ?? '').toUpperCase()
  const multipliers: Record<string, number> = { '': 1, KI: 1024, MI: 1024 ** 2, GI: 1024 ** 3, TI: 1024 ** 4 }
  return amount * (multipliers[unit] ?? 1)
}

export function compareStorageCapacity(a: string, b: string): number {
  return parseStorageBytes(a) - parseStorageBytes(b)
}

const FRACTION_COLUMNS = new Set(['ready', 'completions'])
const NUMERIC_COLUMNS = new Set([
  'restarts',
  'keys',
  'webhooks',
  'validations',
  'endpoints',
  'rules',
  'replicas',
  'value',
  'releaseCount',
  'allowedDisruptions',
  'minAvailable'
])
const STORAGE_COLUMNS = new Set(['capacity'])

export function compareColumnValues(key: string, a: string, b: string): number {
  if (FRACTION_COLUMNS.has(key)) return compareFractionStrings(a, b)
  if (NUMERIC_COLUMNS.has(key)) return compareNumericStrings(a, b)
  if (STORAGE_COLUMNS.has(key)) return compareStorageCapacity(a, b)
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
}

export function columnValueSorter(key: string) {
  return (a: ResourceListItem, b: ResourceListItem): number =>
    compareColumnValues(key, a.columns[key] ?? '', b.columns[key] ?? '')
}

export function statusSorter(a: ResourceListItem, b: ResourceListItem): number {
  return a.statusText.localeCompare(b.statusText, undefined, { sensitivity: 'base' })
}

export type SortOrder = 'ascend' | 'descend'

/**
 * One level of a table's sort. Levels are kept with the free one (the column picked last) first
 * and the locked ones after it; `arrangeSortLevels` puts them in the order that sorts the rows:
 * a locked level goes ahead of the free one while it groups rows, so the free column sorts inside
 * it, and behind it when its values are nearly all different, where it would leave the free column
 * nothing to change.
 */
export interface SortSpec {
  columnKey: string
  order: SortOrder
  locked?: boolean
}

/** The shape Ant Design calls a column sorter with: it negates the result itself on descend. */
export type RowComparator<T> = (a: T, b: T, order?: SortOrder | null) => number

/** The most levels a table sorts by: the free one plus the locked ones under it. */
export const MAX_SORT_LEVELS = 3

/**
 * Rows in the order the levels ask for, first level first. A level whose column has no comparator
 * (hidden, or gone from this table) is skipped. Returns the same array when nothing sorts.
 */
export function sortRows<T>(
  rows: readonly T[],
  specs: readonly SortSpec[],
  comparators: Readonly<Record<string, RowComparator<T> | undefined>>
): T[] {
  const levels = specs.flatMap((spec) => {
    const compare = comparators[spec.columnKey]
    return compare ? [{ compare, order: spec.order }] : []
  })
  if (levels.length === 0) return rows as T[]
  return [...rows].sort((a, b) => {
    for (const { compare, order } of levels) {
      const result = compare(a, b, order)
      if (result !== 0 && !Number.isNaN(result)) return order === 'descend' ? -result : result
    }
    return 0
  })
}

/**
 * How many locked levels sort these rows ahead of the free one. A locked level leads while it
 * groups rows: at least half of them share its value with another row, inside the levels already
 * leading. With no free level, or fewer than two rows, every locked level leads.
 */
export function leadingLockCount<T>(
  rows: readonly T[],
  specs: readonly SortSpec[],
  comparators: Readonly<Record<string, RowComparator<T> | undefined>>
): number {
  const locked = specs.filter((spec) => spec.locked && comparators[spec.columnKey])
  const hasFree = specs.some((spec) => !spec.locked && comparators[spec.columnKey])
  if (!hasFree || locked.length === 0 || rows.length < 2) return locked.length
  const sorted = sortRows(rows, locked, comparators)
  // For each neighbouring pair, how many leading locked levels call the two rows equal.
  const shared = sorted.slice(1).map((row, index) => {
    let depth = 0
    for (const spec of locked) {
      const result = (comparators[spec.columnKey] as RowComparator<T>)(sorted[index], row, spec.order)
      if (result !== 0 && !Number.isNaN(result)) break
      depth += 1
    }
    return depth
  })
  for (let count = locked.length; count > 0; count -= 1) {
    let grouped = 0
    for (let index = 0; index < sorted.length; index += 1) {
      if ((shared[index - 1] ?? 0) >= count || (shared[index] ?? 0) >= count) grouped += 1
    }
    if (grouped * 2 >= sorted.length) return count
  }
  return 0
}

/** The levels in the order that sorts the rows: `leading` locked levels, the free one, the rest. */
export function arrangeSortLevels(specs: readonly SortSpec[], leading: number): SortSpec[] {
  const locked = specs.filter((spec) => spec.locked)
  const free = specs.filter((spec) => !spec.locked)
  return [...locked.slice(0, leading), ...free, ...locked.slice(leading)]
}

/**
 * The sort after a click on a column header.
 * - A locked column only turns around; it is cleared by unlocking it.
 * - The free column goes ascending, descending, then off.
 * - Any other column becomes the free one; the locked ones are kept.
 */
export function nextSortSpecs(specs: readonly SortSpec[], columnKey: string): SortSpec[] {
  const hit = specs.find((spec) => spec.columnKey === columnKey)
  if (hit?.locked) {
    return specs.map((spec) =>
      spec === hit ? { ...spec, order: spec.order === 'ascend' ? 'descend' : 'ascend' } : spec
    )
  }
  const locked = specs.filter((spec) => spec.locked)
  if (hit) return hit.order === 'ascend' ? [{ columnKey, order: 'descend' }, ...locked] : locked
  return [{ columnKey, order: 'ascend' }, ...locked]
}

/** Whether a sorted column can take a lock: it is not locked yet and a level is still left over. */
export function canLockSort(specs: readonly SortSpec[], columnKey: string): boolean {
  const hit = specs.find((spec) => spec.columnKey === columnKey)
  if (!hit || hit.locked) return false
  return specs.filter((spec) => spec.locked).length < MAX_SORT_LEVELS - 1
}

/**
 * Lock or unlock a sorted column. Locking keeps its order when another column is picked; unlocking
 * makes it the free column again, which drops the free column there was.
 */
export function toggleSortLock(specs: readonly SortSpec[], columnKey: string): SortSpec[] {
  const hit = specs.find((spec) => spec.columnKey === columnKey)
  if (!hit) return [...specs]
  const lockedOthers = specs.filter((spec) => spec.locked && spec !== hit)
  if (hit.locked) return [{ columnKey, order: hit.order }, ...lockedOthers]
  if (!canLockSort(specs, columnKey)) return [...specs]
  return [{ columnKey, order: hit.order, locked: true }, ...lockedOthers]
}

/**
 * Sort levels out of anything stored: an array of levels, or the single `{ columnKey, order }`
 * older saved views hold. One free level comes first, the locked ones follow, a column counts once.
 */
export function toSortSpecs(value: unknown): SortSpec[] {
  const raw = Array.isArray(value) ? value : value ? [value] : []
  const seen = new Set<string>()
  const locked: SortSpec[] = []
  let free: SortSpec | null = null
  for (const entry of raw) {
    if (entry === null || typeof entry !== 'object') continue
    const { columnKey, order, locked: isLocked } = entry as Partial<SortSpec>
    if (typeof columnKey !== 'string' || columnKey === '' || seen.has(columnKey)) continue
    if (order !== 'ascend' && order !== 'descend') continue
    seen.add(columnKey)
    if (isLocked === true) {
      if (locked.length < MAX_SORT_LEVELS - 1) locked.push({ columnKey, order, locked: true })
    } else if (!free) {
      free = { columnKey, order }
    }
  }
  return free ? [free, ...locked] : locked
}

export function sameSortSpecs(a: readonly SortSpec[], b: readonly SortSpec[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (spec, index) =>
        spec.columnKey === b[index].columnKey &&
        spec.order === b[index].order &&
        Boolean(spec.locked) === Boolean(b[index].locked)
    )
  )
}
