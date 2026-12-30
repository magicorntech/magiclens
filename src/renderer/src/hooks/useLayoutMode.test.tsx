// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { canUseSplitLayouts, LAYOUT_BREAKPOINTS, useLayoutMode, usesOverlayNavigation } from './useLayoutMode'

/** A window whose width the test sets; its media queries answer and notify like a browser's. */
function fakeViewport(initialWidth: number): { resize: (width: number) => void; listeners: () => number } {
  let width = initialWidth
  const lists: { max: number; matches: boolean; listeners: Set<() => void> }[] = []

  window.matchMedia = ((query: string) => {
    const max = Number(/max-width:\s*(\d+)px/.exec(query)?.[1])
    const list = { max, matches: width <= max, listeners: new Set<() => void>() }
    lists.push(list)
    return {
      media: query,
      get matches() {
        return width <= max
      },
      addEventListener: (_: string, listener: () => void) => list.listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => list.listeners.delete(listener)
    } as unknown as MediaQueryList
  }) as typeof window.matchMedia

  return {
    resize(next) {
      width = next
      for (const list of lists) {
        const matches = width <= list.max
        if (matches === list.matches) continue
        list.matches = matches
        for (const listener of list.listeners) listener()
      }
    },
    listeners: () => lists.reduce((count, list) => count + list.listeners.size, 0)
  }
}

describe('useLayoutMode', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    window.matchMedia = originalMatchMedia
  })

  afterEach(cleanup)

  it('reads the mode at each side of both breakpoints', () => {
    for (const [width, mode] of [
      [LAYOUT_BREAKPOINTS.mobile, 'mobile'],
      [LAYOUT_BREAKPOINTS.mobile + 1, 'compact'],
      [LAYOUT_BREAKPOINTS.compact, 'compact'],
      [LAYOUT_BREAKPOINTS.compact + 1, 'desktop']
    ] as const) {
      fakeViewport(width)
      expect(renderHook(() => useLayoutMode()).result.current, `${width}px`).toBe(mode)
      cleanup()
    }
  })

  it('follows the window across a breakpoint', () => {
    const viewport = fakeViewport(1440)
    const { result } = renderHook(() => useLayoutMode())
    expect(result.current).toBe('desktop')
    act(() => viewport.resize(1000))
    expect(result.current).toBe('compact')
    act(() => viewport.resize(720))
    expect(result.current).toBe('mobile')
    act(() => viewport.resize(1280))
    expect(result.current).toBe('desktop')
  })

  it('stops listening when its component goes away', () => {
    const viewport = fakeViewport(1440)
    const { unmount } = renderHook(() => useLayoutMode())
    expect(viewport.listeners()).toBe(2)
    unmount()
    expect(viewport.listeners()).toBe(0)
  })

  it('keeps split layouts for desktop and overlay navigation for the rest', () => {
    expect(canUseSplitLayouts('desktop')).toBe(true)
    expect(canUseSplitLayouts('compact')).toBe(false)
    expect(usesOverlayNavigation('desktop')).toBe(false)
    expect(usesOverlayNavigation('compact')).toBe(true)
    expect(usesOverlayNavigation('mobile')).toBe(true)
  })
})
