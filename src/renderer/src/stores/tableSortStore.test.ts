import { beforeEach, describe, expect, it } from 'vitest'
import { sanitizeTableSort, tableSortKey, useTableSortStore } from './tableSortStore'

const pods = tableSortKey('cluster-a', 'resource-list-Pods')

describe('table sort store', () => {
  beforeEach(() => {
    useTableSortStore.setState({ byTable: {}, searchByTable: {} })
  })

  it('keeps each cluster and table apart', () => {
    const { setSpecs } = useTableSortStore.getState()
    setSpecs(pods, [{ columnKey: 'age', order: 'descend' }])
    setSpecs(tableSortKey('cluster-b', 'resource-list-Pods'), [{ columnKey: 'name', order: 'ascend' }])

    const { byTable } = useTableSortStore.getState()
    expect(byTable[pods]).toEqual([{ columnKey: 'age', order: 'descend' }])
    expect(byTable[tableSortKey('cluster-b', 'resource-list-Pods')]).toEqual([{ columnKey: 'name', order: 'ascend' }])
    expect(byTable[tableSortKey('cluster-a', 'resource-list-Nodes')]).toBeUndefined()
  })

  it('remembers that a sort was cleared, so a default order does not come back', () => {
    const { setSpecs } = useTableSortStore.getState()
    setSpecs(pods, [{ columnKey: 'age', order: 'descend' }])
    setSpecs(pods, [])
    expect(useTableSortStore.getState().byTable[pods]).toEqual([])
  })

  it('does not write when the sort is unchanged', () => {
    const { setSpecs } = useTableSortStore.getState()
    setSpecs(pods, [{ columnKey: 'age', order: 'descend' }])
    const before = useTableSortStore.getState().byTable
    setSpecs(pods, [{ columnKey: 'age', order: 'descend' }])
    expect(useTableSortStore.getState().byTable).toBe(before)
  })

  it('forgets one cluster and leaves the others', () => {
    const { setSpecs, setSearch, forgetScope } = useTableSortStore.getState()
    const other = tableSortKey('cluster-ab', 'resource-list-Pods')
    setSpecs(pods, [{ columnKey: 'age', order: 'descend' }])
    setSpecs(other, [{ columnKey: 'name', order: 'ascend' }])
    setSearch(pods, 'api')
    setSearch(other, 'web')

    forgetScope('cluster-a')

    const state = useTableSortStore.getState()
    expect(Object.keys(state.byTable)).toEqual([other])
    expect(state.searchByTable).toEqual({ [other]: 'web' })
  })

  it('writes the sort to disk but not the search', () => {
    const { setSpecs, setSearch } = useTableSortStore.getState()
    setSpecs(pods, [{ columnKey: 'age', order: 'descend' }])
    setSearch(pods, 'api')
    const { partialize } = useTableSortStore.persist.getOptions()
    expect(partialize?.(useTableSortStore.getState())).toEqual({
      byTable: { [pods]: [{ columnKey: 'age', order: 'descend' }] }
    })
    setSearch(pods, '')
    expect(useTableSortStore.getState().searchByTable).toEqual({})
  })
})

describe('sanitizeTableSort', () => {
  it('drops what is not a sort and survives junk', () => {
    expect(sanitizeTableSort(null)).toEqual({ byTable: {} })
    expect(sanitizeTableSort({ byTable: 'x' })).toEqual({ byTable: {} })
    expect(
      sanitizeTableSort({
        byTable: {
          a: [{ columnKey: 'age', order: 'descend', locked: true }, { columnKey: 'bad', order: 'up' }],
          b: 'junk',
          c: { columnKey: 'name', order: 'ascend' }
        }
      })
    ).toEqual({
      byTable: {
        a: [{ columnKey: 'age', order: 'descend', locked: true }],
        b: [],
        c: [{ columnKey: 'name', order: 'ascend' }]
      }
    })
  })
})
