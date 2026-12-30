// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useResizableHeight } from './useResizableHeight'

const config = { storageKey: 'test-height', autoUntilCustomizedKey: 'test-height-custom', min: 200, max: 900, defaultHeight: 420 }

beforeEach(() => localStorage.clear())
afterEach(cleanup)

describe('useResizableHeight', () => {
  it('fits its content until the height is set by hand', () => {
    const { result } = renderHook(() => useResizableHeight(config))
    expect(result.current.isCustomized).toBe(false)

    act(() => result.current.updateHeight(300, { markCustomized: false }))
    expect(result.current.isCustomized).toBe(false)

    act(() => result.current.updateHeight(520))
    expect(result.current.isCustomized).toBe(true)
    expect(result.current.height).toBe(520)
    expect(localStorage.getItem('test-height-custom')).toBe('1')
  })

  it('remembers a height set by hand the next time it opens', () => {
    const first = renderHook(() => useResizableHeight(config))
    act(() => first.result.current.updateHeight(520))
    first.unmount()

    const { result } = renderHook(() => useResizableHeight(config))
    expect(result.current.isCustomized).toBe(true)
    expect(result.current.height).toBe(520)
  })

  it('goes back to fitting its content on resetToAuto, now and the next time it opens', () => {
    const first = renderHook(() => useResizableHeight(config))
    act(() => first.result.current.updateHeight(520))
    act(() => first.result.current.resetToAuto())
    expect(first.result.current.isCustomized).toBe(false)
    first.unmount()

    const { result } = renderHook(() => useResizableHeight(config))
    expect(result.current.isCustomized).toBe(false)
  })

  it('keeps the height inside its limits', () => {
    const { result } = renderHook(() => useResizableHeight(config))
    act(() => result.current.updateHeight(5000))
    expect(result.current.height).toBe(900)
    act(() => result.current.updateHeight(10))
    expect(result.current.height).toBe(200)
  })
})
