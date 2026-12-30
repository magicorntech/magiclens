import { useSyncExternalStore } from 'react'

export type LayoutMode = 'mobile' | 'compact' | 'desktop'

/**
 * The window widths the layout changes at. Stylesheets use the same two numbers
 * (`@media (max-width: 768px)`, `(max-width: 1024px)`); a rule that needs another width is about
 * its own content, not the layout mode.
 */
export const LAYOUT_BREAKPOINTS = {
  mobile: 768,
  compact: 1024
} as const

const MOBILE_QUERY = `(max-width: ${LAYOUT_BREAKPOINTS.mobile}px)`
const COMPACT_QUERY = `(max-width: ${LAYOUT_BREAKPOINTS.compact}px)`

/**
 * The mode comes from the media queries themselves, not from `innerWidth`, so it changes on the
 * same pixel the stylesheets do, at any zoom, and only when a breakpoint is crossed.
 */
function subscribe(onChange: () => void): () => void {
  const lists = [window.matchMedia(MOBILE_QUERY), window.matchMedia(COMPACT_QUERY)]
  for (const list of lists) list.addEventListener('change', onChange)
  return () => {
    for (const list of lists) list.removeEventListener('change', onChange)
  }
}

function currentLayoutMode(): LayoutMode {
  if (window.matchMedia(MOBILE_QUERY).matches) return 'mobile'
  if (window.matchMedia(COMPACT_QUERY).matches) return 'compact'
  return 'desktop'
}

export function useLayoutMode(): LayoutMode {
  return useSyncExternalStore(subscribe, currentLayoutMode)
}

export function canUseSplitLayouts(mode: LayoutMode): boolean {
  return mode === 'desktop'
}

export function usesOverlayNavigation(mode: LayoutMode): boolean {
  return mode !== 'desktop'
}
