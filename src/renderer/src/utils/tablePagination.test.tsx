// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useTablePagination } from './tablePagination'

afterEach(() => cleanup())

describe('useTablePagination', () => {
  it('renders once on mount: the reset that runs then changes nothing', () => {
    let renders = 0
    const { result } = renderHook(() => {
      renders += 1
      return useTablePagination(['pods'], { defaultPageSize: 20 })
    })
    expect(renders).toBe(1)
    expect(result.current.pagination).toEqual({ current: 1, pageSize: 20 })
  })

  it('keeps the same pagination when a reset dependency changes on the first page', () => {
    const { result, rerender } = renderHook(({ dep }) => useTablePagination([dep], { defaultPageSize: 20 }), {
      initialProps: { dep: 'pods' }
    })
    const before = result.current.pagination
    rerender({ dep: 'deployments' })
    expect(result.current.pagination).toBe(before)
  })

  it('goes back to the first page when a reset dependency changes', () => {
    const { result, rerender } = renderHook(({ dep }) => useTablePagination([dep], { defaultPageSize: 20 }), {
      initialProps: { dep: 'pods' }
    })
    act(() => result.current.setPagination({ current: 3, pageSize: 20 }))
    expect(result.current.pagination.current).toBe(3)
    rerender({ dep: 'deployments' })
    expect(result.current.pagination).toEqual({ current: 1, pageSize: 20 })
  })

  it('keeps the page size picked in the table when a reset dependency changes', () => {
    const { result, rerender } = renderHook(({ sort }) => useTablePagination(['pods', sort], { defaultPageSize: 20 }), {
      initialProps: { sort: 'name:asc' }
    })
    act(() => result.current.setPagination({ current: 2, pageSize: 50 }))
    rerender({ sort: 'age:desc' })
    expect(result.current.pagination).toEqual({ current: 1, pageSize: 50 })
    rerender({ sort: 'age:asc' })
    expect(result.current.pagination).toEqual({ current: 1, pageSize: 50 })
  })

  it('replaces a picked page size when the default changes', () => {
    const { result, rerender } = renderHook(({ size }) => useTablePagination(['pods'], { defaultPageSize: size }), {
      initialProps: { size: 20 }
    })
    act(() => result.current.setPagination({ current: 1, pageSize: 50 }))
    rerender({ size: 30 })
    expect(result.current.pagination).toEqual({ current: 1, pageSize: 30 })
  })

  it('follows a new default page size', () => {
    const { result, rerender } = renderHook(({ size }) => useTablePagination(['pods'], { defaultPageSize: size }), {
      initialProps: { size: 20 }
    })
    rerender({ size: 50 })
    expect(result.current.pagination).toEqual({ current: 1, pageSize: 50 })
  })
})
