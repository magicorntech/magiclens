// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ColumnType } from 'antd/es/table'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import { tableSortKey, useTableSortStore } from '../stores/tableSortStore'
import { ResizableTable } from './ResizableTable'

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
}

if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false
  })) as typeof window.matchMedia
}

interface Pod {
  id: string
  name: string
  ns: string
  restarts: number
}

const pods: Pod[] = [
  { id: '1', name: 'api', ns: 'shop', restarts: 3 },
  { id: '2', name: 'web', ns: 'core', restarts: 0 },
  { id: '3', name: 'db', ns: 'shop', restarts: 7 },
  { id: '4', name: 'cache', ns: 'core', restarts: 5 }
]

const columns: ColumnType<Pod>[] = [
  { title: 'Name', dataIndex: 'name', key: 'name', sorter: (a, b) => a.name.localeCompare(b.name) },
  { title: 'Namespace', dataIndex: 'ns', key: 'ns', sorter: (a, b) => a.ns.localeCompare(b.ns) },
  { title: 'Restarts', dataIndex: 'restarts', key: 'restarts', sorter: (a, b) => a.restarts - b.restarts },
  { title: 'Id', dataIndex: 'id', key: 'id' }
]

function show(scope: string | undefined): void {
  render(
    <ResizableTable<Pod>
      tableKey="pods"
      sortScope={scope}
      rowKey="id"
      columns={columns}
      dataSource={pods}
      pagination={false}
    />
  )
}

// A sorted header's name also carries its lock button's label, so match the leading word.
const header = (name: string): HTMLElement => screen.getByRole('columnheader', { name: new RegExp(`^${name}( |$)`) })
const order = (): string[] =>
  screen
    .getAllByRole('row')
    .filter((row) => row.getAttribute('data-row-key'))
    .map((row) => String(within(row).getAllByRole('cell')[0].textContent))

describe('table sort', () => {
  beforeEach(() => {
    void i18n.changeLanguage('en')
    useTableSortStore.setState({ byTable: {}, searchByTable: {} })
    window.localStorage.clear()
  })
  afterEach(cleanup)

  it('sorts on a header click and says so to assistive tech', () => {
    show('cluster-a')
    expect(order()).toEqual(['api', 'web', 'db', 'cache'])
    expect(header('Name').getAttribute('aria-sort')).toBe('none')

    fireEvent.click(header('Name'))
    expect(order()).toEqual(['api', 'cache', 'db', 'web'])
    expect(header('Name').getAttribute('aria-sort')).toBe('ascending')

    fireEvent.click(header('Name'))
    expect(order()).toEqual(['web', 'db', 'cache', 'api'])
    expect(header('Name').getAttribute('aria-sort')).toBe('descending')

    fireEvent.click(header('Name'))
    expect(order()).toEqual(['api', 'web', 'db', 'cache'])
  })

  it('sorts from the keyboard', () => {
    show('cluster-a')
    fireEvent.keyDown(header('Restarts'), { key: 'Enter' })
    expect(order()).toEqual(['web', 'api', 'cache', 'db'])
  })

  it('leaves a column without a sorter alone', () => {
    show('cluster-a')
    expect(header('Id').getAttribute('aria-sort')).toBeNull()
    fireEvent.click(header('Id'))
    expect(order()).toEqual(['api', 'web', 'db', 'cache'])
  })

  it('locks a sort so the next column sorts the table and keeps it underneath', () => {
    show('cluster-a')
    fireEvent.click(header('Restarts'))
    fireEvent.click(header('Restarts'))
    fireEvent.click(screen.getByRole('button', { name: 'Lock this sort' }))
    expect(screen.getByRole('button', { name: 'Unlock this sort' }).getAttribute('aria-pressed')).toBe('true')
    // The lock itself does not turn the column around.
    expect(header('Restarts').getAttribute('aria-sort')).toBe('descending')
    expect(order()).toEqual(['db', 'cache', 'api', 'web'])

    fireEvent.click(header('Namespace'))
    expect(order()).toEqual(['cache', 'web', 'db', 'api'])
    fireEvent.click(header('Namespace'))
    expect(order()).toEqual(['db', 'api', 'cache', 'web'])

    // The locked column turns around and stays under the picked one.
    fireEvent.click(header('Restarts'))
    expect(order()).toEqual(['api', 'db', 'web', 'cache'])

    fireEvent.click(screen.getByRole('button', { name: 'Unlock this sort' }))
    expect(header('Namespace').getAttribute('aria-sort')).toBe('none')
    expect(order()).toEqual(['web', 'api', 'cache', 'db'])
  })

  it('still sorts by another column after a column of all-different values is locked', () => {
    show('cluster-a')
    fireEvent.click(header('Name'))
    fireEvent.click(screen.getByRole('button', { name: 'Lock this sort' }))
    expect(order()).toEqual(['api', 'cache', 'db', 'web'])

    fireEvent.click(header('Namespace'))
    expect(order()).toEqual(['cache', 'web', 'api', 'db'])
    expect(header('Name').getAttribute('aria-sort')).toBe('ascending')
    expect(screen.getByRole('button', { name: 'Unlock this sort' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('keeps a locked column that groups rows in its order and sorts the next column inside it', () => {
    const rank = (name: string): string | null | undefined =>
      header(name).querySelector('.ml-th-sort__rank')?.textContent
    show('cluster-a')
    fireEvent.click(header('Namespace'))
    fireEvent.click(screen.getByRole('button', { name: 'Lock this sort' }))
    expect(order()).toEqual(['web', 'cache', 'api', 'db'])

    fireEvent.click(header('Name'))
    expect(order()).toEqual(['cache', 'web', 'api', 'db'])
    expect([rank('Namespace'), rank('Name')]).toEqual(['1', '2'])
    fireEvent.click(header('Name'))
    expect(order()).toEqual(['web', 'cache', 'db', 'api'])

    // Another pick replaces the free column; the namespaces stay together.
    fireEvent.click(header('Restarts'))
    expect(order()).toEqual(['web', 'cache', 'api', 'db'])
    expect(header('Name').getAttribute('aria-sort')).toBe('none')

    // The locked column turns around as a whole.
    fireEvent.click(header('Namespace'))
    expect(order()).toEqual(['api', 'db', 'web', 'cache'])
  })

  it('numbers the picked column first when the locked one cannot group', () => {
    show('cluster-a')
    fireEvent.click(header('Name'))
    fireEvent.click(screen.getByRole('button', { name: 'Lock this sort' }))
    fireEvent.click(header('Namespace'))
    expect(header('Namespace').querySelector('.ml-th-sort__rank')?.textContent).toBe('1')
    expect(header('Name').querySelector('.ml-th-sort__rank')?.textContent).toBe('2')
  })

  it('remembers the sort per scope across a remount', () => {
    show('cluster-a')
    fireEvent.click(header('Restarts'))
    fireEvent.click(header('Restarts'))
    expect(order()).toEqual(['db', 'cache', 'api', 'web'])
    cleanup()

    show('cluster-b')
    expect(order()).toEqual(['api', 'web', 'db', 'cache'])
    cleanup()

    show('cluster-a')
    expect(order()).toEqual(['db', 'cache', 'api', 'web'])
    expect(useTableSortStore.getState().byTable[tableSortKey('cluster-a', 'pods')]).toEqual([
      { columnKey: 'restarts', order: 'descend' }
    ])
  })

  it('keeps Ant Design’s own sort when no scope is given', () => {
    show(undefined)
    expect(header('Name').getAttribute('aria-sort')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Lock this sort' })).toBeNull()
  })
})
