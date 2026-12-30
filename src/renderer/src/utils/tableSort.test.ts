import { describe, expect, it } from 'vitest'
import {
  arrangeSortLevels,
  leadingLockCount,
  canLockSort,
  compareAgeTimestamps,
  compareUsageRatio,
  MAX_SORT_LEVELS,
  nextSortSpecs,
  sameSortSpecs,
  sortRows,
  toggleSortLock,
  toSortSpecs,
  type RowComparator,
  type SortSpec
} from './tableSort'

describe('compareUsageRatio', () => {
  it('orders by usage divided by the request, not by raw usage', () => {
    // 0.2 / 0.2 = 100% should rank above 0.5 / 2 = 25% when ascending
    const highPercent = compareUsageRatio(0.2, 0.2, 0.5, 2, 'ascend')
    expect(highPercent).toBeGreaterThan(0)
    const lowPercent = compareUsageRatio(0.5, 2, 0.2, 0.2, 'ascend')
    expect(lowPercent).toBeLessThan(0)
  })

  it('breaks equal percents by absolute usage', () => {
    // both 50%: 1/2 then 0.1/0.2
    expect(compareUsageRatio(1, 2, 0.1, 0.2, 'ascend')).toBeGreaterThan(0)
  })

  it('keeps rows without usage at the bottom when descending', () => {
    // antd negates the result on descend, so a negative result here means
    // the missing row is treated as larger and lands last after that flip
    expect(compareUsageRatio(undefined, 1, 0.4, 1, 'descend')).toBeLessThan(0)
    expect(compareUsageRatio(0.4, 1, undefined, 1, 'descend')).toBeGreaterThan(0)
  })
})

interface Row {
  name: string
  ns: string
  restarts: number
  age: string | null
}

const rows: Row[] = [
  { name: 'api', ns: 'shop', restarts: 3, age: '2026-01-03T00:00:00Z' },
  { name: 'web', ns: 'core', restarts: 0, age: '2026-01-01T00:00:00Z' },
  { name: 'db', ns: 'shop', restarts: 7, age: null },
  { name: 'cache', ns: 'core', restarts: 3, age: '2026-01-02T00:00:00Z' }
]

const comparators: Record<string, RowComparator<Row>> = {
  name: (a, b) => a.name.localeCompare(b.name),
  ns: (a, b) => a.ns.localeCompare(b.ns),
  restarts: (a, b) => a.restarts - b.restarts,
  age: (a, b, order) => compareAgeTimestamps(a.age, b.age, order)
}

const names = (specs: SortSpec[]): string[] => sortRows(rows, specs, comparators).map((row) => row.name)

describe('sortRows', () => {
  it('returns the same rows when nothing sorts', () => {
    expect(sortRows(rows, [], comparators)).toBe(rows)
    expect(sortRows(rows, [{ columnKey: 'gone', order: 'ascend' }], comparators)).toBe(rows)
  })

  it('sorts one level in either direction without touching the input', () => {
    expect(names([{ columnKey: 'name', order: 'ascend' }])).toEqual(['api', 'cache', 'db', 'web'])
    expect(names([{ columnKey: 'name', order: 'descend' }])).toEqual(['web', 'db', 'cache', 'api'])
    expect(rows[0].name).toBe('api')
  })

  it('sorts the second level within the first', () => {
    expect(
      names([
        { columnKey: 'ns', order: 'ascend' },
        { columnKey: 'restarts', order: 'descend', locked: true }
      ])
    ).toEqual(['cache', 'web', 'db', 'api'])
    expect(
      names([
        { columnKey: 'ns', order: 'descend' },
        { columnKey: 'name', order: 'ascend', locked: true }
      ])
    ).toEqual(['api', 'db', 'cache', 'web'])
  })

  it('lets a column picked after a locked one reorder the rows, whatever was locked', () => {
    // Every name is different: sorted first, a locked name would leave nothing for a second level to do.
    const lockedName: SortSpec[] = [{ columnKey: 'name', order: 'ascend', locked: true }]
    expect(names(lockedName)).toEqual(['api', 'cache', 'db', 'web'])
    expect(names(nextSortSpecs(lockedName, 'ns'))).toEqual(['cache', 'web', 'api', 'db'])
    expect(names(nextSortSpecs(nextSortSpecs(lockedName, 'ns'), 'ns'))).toEqual(['api', 'db', 'cache', 'web'])
  })

  it('keeps the order rows came in for equal rows', () => {
    expect(names([{ columnKey: 'restarts', order: 'ascend' }])).toEqual(['web', 'api', 'cache', 'db'])
  })

  it('skips a level whose column is not in the table', () => {
    expect(
      names([
        { columnKey: 'gone', order: 'ascend', locked: true },
        { columnKey: 'name', order: 'ascend' }
      ])
    ).toEqual(['api', 'cache', 'db', 'web'])
  })

  it('keeps a missing age last, youngest first or oldest first', () => {
    expect(names([{ columnKey: 'age', order: 'ascend' }])).toEqual(['api', 'cache', 'web', 'db'])
    expect(names([{ columnKey: 'age', order: 'descend' }])).toEqual(['web', 'cache', 'api', 'db'])
  })
})

describe('leadingLockCount', () => {
  const free: SortSpec = { columnKey: 'name', order: 'ascend' }
  const lockedNs: SortSpec = { columnKey: 'ns', order: 'ascend', locked: true }
  const lockedName: SortSpec = { columnKey: 'name', order: 'ascend', locked: true }
  const lockedRestarts: SortSpec = { columnKey: 'restarts', order: 'ascend', locked: true }

  it('puts a locked column that groups rows ahead of the free one', () => {
    expect(leadingLockCount(rows, [free, lockedNs], comparators)).toBe(1)
  })

  it('puts a locked column of all-different values behind the free one', () => {
    expect(leadingLockCount(rows, [{ columnKey: 'ns', order: 'ascend' }, lockedName], comparators)).toBe(0)
  })

  it('does not let a few repeated values make a locked column lead', () => {
    // One name twice among five rows: a locked name ahead would leave the next column one pair to order.
    const mostlyDifferent = [...rows, { name: 'api', ns: 'core', restarts: 1, age: null }]
    expect(leadingLockCount(mostlyDifferent, [{ columnKey: 'ns', order: 'ascend' }, lockedName], comparators)).toBe(0)
  })

  it('stops at the locked level that no longer groups the rows the levels ahead left together', () => {
    // Namespace groups all four rows; restarts inside a namespace are all different.
    expect(leadingLockCount(rows, [free, lockedNs, lockedRestarts], comparators)).toBe(1)
    const sameRestarts = rows.map((row) => ({ ...row, restarts: 1 }))
    expect(leadingLockCount(sameRestarts, [free, lockedNs, lockedRestarts], comparators)).toBe(2)
  })

  it('counts every locked level when no free one sorts or there is nothing to group', () => {
    expect(leadingLockCount(rows, [lockedName], comparators)).toBe(1)
    expect(leadingLockCount(rows.slice(0, 1), [free, lockedNs], comparators)).toBe(1)
    // A locked level whose column is not in the table is not a level.
    expect(leadingLockCount(rows, [free, { columnKey: 'gone', order: 'ascend', locked: true }], comparators)).toBe(0)
  })
})

describe('arrangeSortLevels', () => {
  const free: SortSpec = { columnKey: 'name', order: 'ascend' }
  const first: SortSpec = { columnKey: 'ns', order: 'ascend', locked: true }
  const second: SortSpec = { columnKey: 'restarts', order: 'descend', locked: true }

  it('puts the leading locked levels first, then the free one, then the rest', () => {
    expect(arrangeSortLevels([free, first, second], 2)).toEqual([first, second, free])
    expect(arrangeSortLevels([free, first, second], 1)).toEqual([first, free, second])
    expect(arrangeSortLevels([free, first, second], 0)).toEqual([free, first, second])
    expect(arrangeSortLevels([first], 1)).toEqual([first])
  })

  it('sorts the picked column inside a locked one that groups, and ahead of one that does not', () => {
    const arranged = (specs: SortSpec[]): string[] =>
      names(arrangeSortLevels(specs, leadingLockCount(rows, specs, comparators)))
    const lockedNs: SortSpec[] = [{ columnKey: 'ns', order: 'ascend', locked: true }]
    expect(arranged(nextSortSpecs(lockedNs, 'name'))).toEqual(['cache', 'web', 'api', 'db'])
    expect(arranged(nextSortSpecs(nextSortSpecs(lockedNs, 'name'), 'name'))).toEqual(['web', 'cache', 'db', 'api'])
    const lockedName: SortSpec[] = [{ columnKey: 'name', order: 'descend', locked: true }]
    expect(arranged(nextSortSpecs(lockedName, 'restarts'))).toEqual(['web', 'cache', 'api', 'db'])
  })
})

describe('nextSortSpecs', () => {
  it('walks one column through ascending, descending and off', () => {
    const first = nextSortSpecs([], 'name')
    expect(first).toEqual([{ columnKey: 'name', order: 'ascend' }])
    const second = nextSortSpecs(first, 'name')
    expect(second).toEqual([{ columnKey: 'name', order: 'descend' }])
    expect(nextSortSpecs(second, 'name')).toEqual([])
  })

  it('replaces the sort when another column is picked and nothing is locked', () => {
    expect(nextSortSpecs([{ columnKey: 'name', order: 'descend' }], 'age')).toEqual([
      { columnKey: 'age', order: 'ascend' }
    ])
  })

  it('puts the picked column ahead of a locked one, and cycles only that one', () => {
    const locked: SortSpec[] = [{ columnKey: 'ns', order: 'ascend', locked: true }]
    const withAge = nextSortSpecs(locked, 'age')
    expect(withAge).toEqual([{ columnKey: 'age', order: 'ascend' }, ...locked])
    const ageDown = nextSortSpecs(withAge, 'age')
    expect(ageDown).toEqual([{ columnKey: 'age', order: 'descend' }, ...locked])
    expect(nextSortSpecs(ageDown, 'age')).toEqual(locked)
    expect(nextSortSpecs(withAge, 'name')).toEqual([{ columnKey: 'name', order: 'ascend' }, ...locked])
  })

  it('only turns a locked column around', () => {
    const specs: SortSpec[] = [
      { columnKey: 'age', order: 'descend' },
      { columnKey: 'ns', order: 'ascend', locked: true }
    ]
    const turned = nextSortSpecs(specs, 'ns')
    expect(turned).toEqual([
      { columnKey: 'age', order: 'descend' },
      { columnKey: 'ns', order: 'descend', locked: true }
    ])
    expect(nextSortSpecs(turned, 'ns')).toEqual(specs)
  })
})

describe('toggleSortLock', () => {
  it('locks the sorted column and leaves room for the next pick', () => {
    const locked = toggleSortLock([{ columnKey: 'ns', order: 'descend' }], 'ns')
    expect(locked).toEqual([{ columnKey: 'ns', order: 'descend', locked: true }])
  })

  it('unlocking keeps that column as the sort and drops the free column there was', () => {
    expect(
      toggleSortLock(
        [
          { columnKey: 'age', order: 'descend' },
          { columnKey: 'ns', order: 'ascend', locked: true }
        ],
        'ns'
      )
    ).toEqual([{ columnKey: 'ns', order: 'ascend' }])
  })

  it('keeps the newest lock ahead of the older ones', () => {
    const specs = toggleSortLock(
      [
        { columnKey: 'age', order: 'descend' },
        { columnKey: 'ns', order: 'ascend', locked: true }
      ],
      'age'
    )
    expect(specs).toEqual([
      { columnKey: 'age', order: 'descend', locked: true },
      { columnKey: 'ns', order: 'ascend', locked: true }
    ])
    expect(nextSortSpecs(specs, 'name')[0]).toEqual({ columnKey: 'name', order: 'ascend' })
  })

  it('does nothing for a column that is not sorted', () => {
    const specs: SortSpec[] = [{ columnKey: 'ns', order: 'ascend' }]
    expect(toggleSortLock(specs, 'age')).toEqual(specs)
  })

  it('stops locking once only the free level is left', () => {
    let specs: SortSpec[] = []
    for (const key of ['a', 'b', 'c', 'd']) {
      specs = nextSortSpecs(specs, key)
      specs = toggleSortLock(specs, key)
    }
    expect(specs.filter((spec) => spec.locked)).toHaveLength(MAX_SORT_LEVELS - 1)
    expect(specs).toHaveLength(MAX_SORT_LEVELS)
    expect(specs[0].locked).toBeUndefined()
    expect(canLockSort(specs, specs[0].columnKey)).toBe(false)
  })
})

describe('toSortSpecs', () => {
  it('reads the single sort older saved views hold', () => {
    expect(toSortSpecs({ columnKey: 'name', order: 'descend' })).toEqual([{ columnKey: 'name', order: 'descend' }])
    expect(toSortSpecs({})).toEqual([])
    expect(toSortSpecs({ columnKey: 'name', order: null })).toEqual([])
    expect(toSortSpecs(undefined)).toEqual([])
  })

  it('puts the free level first, keeps one of it and one level per column', () => {
    expect(
      toSortSpecs([
        { columnKey: 'age', order: 'ascend' },
        { columnKey: 'ns', order: 'descend', locked: true },
        { columnKey: 'ns', order: 'ascend' },
        { columnKey: 'name', order: 'ascend' },
        { columnKey: 7, order: 'ascend' },
        'junk',
        null
      ])
    ).toEqual([
      { columnKey: 'age', order: 'ascend' },
      { columnKey: 'ns', order: 'descend', locked: true }
    ])
  })

  it('reads levels stored locked-first the same way', () => {
    expect(
      toSortSpecs([
        { columnKey: 'ns', order: 'descend', locked: true },
        { columnKey: 'age', order: 'ascend' }
      ])
    ).toEqual([
      { columnKey: 'age', order: 'ascend' },
      { columnKey: 'ns', order: 'descend', locked: true }
    ])
  })
})

describe('sameSortSpecs', () => {
  it('compares column, direction and lock, in order', () => {
    const a: SortSpec[] = [{ columnKey: 'ns', order: 'ascend', locked: true }]
    expect(sameSortSpecs(a, [{ columnKey: 'ns', order: 'ascend', locked: true }])).toBe(true)
    expect(sameSortSpecs(a, [{ columnKey: 'ns', order: 'ascend' }])).toBe(false)
    expect(sameSortSpecs(a, [{ columnKey: 'ns', order: 'descend', locked: true }])).toBe(false)
    expect(sameSortSpecs(a, [])).toBe(false)
    expect(sameSortSpecs([], [])).toBe(true)
  })
})
