import type { PersistedUiState } from '@shared/types/cluster'

/*
 * State transitions for cluster tabs and the two-pane split, kept pure so every way of opening,
 * closing or removing a cluster follows the same rules. While split is on, the panes hold two
 * different open tabs and the active cluster is the focused pane's: shortcuts, the header and
 * leaving split then all agree on which cluster is in front. While split is off, the pane ids
 * are only the last pairing, kept so split can come back as it was.
 */

export type SplitPane = 'left' | 'right'

/** Left pane's share of the split width, in percent. */
export const SPLIT_RATIO_DEFAULT = 50
export const SPLIT_RATIO_MIN = 20
export const SPLIT_RATIO_MAX = 80

export interface ClusterTabsState {
  openedTabs: string[]
  activeClusterId: string | null
  splitView: boolean
  splitLeftClusterId: string | null
  splitRightClusterId: string | null
  focusedSplitPane: SplitPane
}

export type ClusterTabsPatch = Partial<ClusterTabsState>

export function clampSplitRatio(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return SPLIT_RATIO_DEFAULT
  return Math.min(SPLIT_RATIO_MAX, Math.max(SPLIT_RATIO_MIN, Math.round(value * 10) / 10))
}

/**
 * The ratio to draw in a split `widthPx` wide: the stored one, moved just far enough that neither
 * pane is narrower than `minPanePx`. Until the width is known it is the stored ratio.
 */
export function fitSplitRatio(ratio: number, widthPx: number, minPanePx: number): number {
  if (widthPx <= 0) return ratio
  // No room for two full panes: share what there is evenly.
  if (widthPx < minPanePx * 2) return SPLIT_RATIO_DEFAULT
  const min = (minPanePx / widthPx) * 100
  return Math.min(100 - min, Math.max(min, ratio))
}

function paneCluster(state: ClusterTabsState, pane: SplitPane): string | null {
  return pane === 'left' ? state.splitLeftClusterId : state.splitRightClusterId
}

/** On screen: either pane in split view, else the active tab. */
export function isClusterVisible(state: ClusterTabsState, id: string): boolean {
  if (state.splitView) return id === state.splitLeftClusterId || id === state.splitRightClusterId
  return id === state.activeClusterId
}

/** Bring an open tab in front: in split it takes the focused pane, unless the other pane already shows it. */
export function showCluster(state: ClusterTabsState, id: string): ClusterTabsPatch {
  if (!state.splitView) return { activeClusterId: id }
  if (id === state.splitLeftClusterId) return { activeClusterId: id, focusedSplitPane: 'left' }
  if (id === state.splitRightClusterId) return { activeClusterId: id, focusedSplitPane: 'right' }
  return state.focusedSplitPane === 'left'
    ? { activeClusterId: id, splitLeftClusterId: id }
    : { activeClusterId: id, splitRightClusterId: id }
}

/** Null when the pane already has focus, so a click inside it does not write state. */
export function focusPane(state: ClusterTabsState, pane: SplitPane): ClusterTabsPatch | null {
  const activeClusterId = (state.splitView ? paneCluster(state, pane) : null) ?? state.activeClusterId
  if (state.focusedSplitPane === pane && state.activeClusterId === activeClusterId) return null
  return { focusedSplitPane: pane, activeClusterId }
}

/**
 * Panes for turning split on, or null with fewer than two tabs. The last pairing comes back when
 * the active tab is part of it; otherwise the active tab goes left, beside its neighbour in the
 * tab strip.
 */
export function enterSplit(state: ClusterTabsState): ClusterTabsPatch | null {
  const tabs = state.openedTabs
  const active = state.activeClusterId && tabs.includes(state.activeClusterId) ? state.activeClusterId : tabs[0]
  if (!active) return null
  const { splitLeftClusterId: left, splitRightClusterId: right } = state
  if (left && right && left !== right && tabs.includes(left) && tabs.includes(right)) {
    if (active === left || active === right) {
      return { splitView: true, activeClusterId: active, focusedSplitPane: active === left ? 'left' : 'right' }
    }
  }
  const at = tabs.indexOf(active)
  const partner = tabs[at + 1] ?? tabs[at - 1]
  if (!partner) return null
  return {
    splitView: true,
    activeClusterId: active,
    splitLeftClusterId: active,
    splitRightClusterId: partner,
    focusedSplitPane: 'left'
  }
}

/** The focused pane's cluster stays in front; the pane ids stay as the pairing to come back to. */
export function leaveSplit(state: ClusterTabsState): ClusterTabsPatch {
  const focused = state.splitView ? paneCluster(state, state.focusedSplitPane) : null
  return { splitView: false, activeClusterId: focused ?? state.activeClusterId }
}

/** Show an open tab in one pane, turning split on if needed. Null when there is no second tab. */
export function openInPane(state: ClusterTabsState, id: string, pane: SplitPane): ClusterTabsPatch | null {
  const tabs = state.openedTabs
  if (!tabs.includes(id)) return null
  const here = paneCluster(state, pane)
  const there = paneCluster(state, pane === 'left' ? 'right' : 'left')
  // In split, moving a cluster across swaps the panes instead of dropping the one it replaces.
  let other = state.splitView ? (there === id ? here : there) : state.activeClusterId
  if (!other || other === id || !tabs.includes(other)) {
    const at = tabs.indexOf(id)
    other = tabs[at + 1] ?? tabs[at - 1] ?? null
  }
  if (!other) return null
  return {
    splitView: true,
    activeClusterId: id,
    focusedSplitPane: pane,
    splitLeftClusterId: pane === 'left' ? id : other,
    splitRightClusterId: pane === 'right' ? id : other
  }
}

/**
 * Tab state after closing `ids`, or null when none of them is open. Like a browser, a closed tab
 * hands over to its right neighbour, else its left one. A split pane is refilled the same way
 * (never with the other pane's cluster), and split ends when a pane cannot be refilled.
 */
export function closeTabs(state: ClusterTabsState, ids: string[]): ClusterTabsPatch | null {
  const closing = new Set(ids.filter((id) => state.openedTabs.includes(id)))
  if (closing.size === 0) return null
  const openedTabs = state.openedTabs.filter((t) => !closing.has(t))

  const successor = (id: string | null, taken: string | null): string | null => {
    if (!id || !closing.has(id)) return id
    const at = state.openedTabs.indexOf(id)
    const free = (t: string): boolean => !closing.has(t) && t !== taken
    return state.openedTabs.slice(at + 1).find(free) ?? state.openedTabs.slice(0, at).reverse().find(free) ?? null
  }

  if (!state.splitView) {
    const kept = (id: string | null): string | null => (id && !closing.has(id) ? id : null)
    return {
      openedTabs,
      activeClusterId: successor(state.activeClusterId, null),
      splitLeftClusterId: kept(state.splitLeftClusterId),
      splitRightClusterId: kept(state.splitRightClusterId)
    }
  }

  const focusedPane = state.focusedSplitPane
  const otherBefore = paneCluster(state, focusedPane === 'left' ? 'right' : 'left')
  // The focused pane picks first, so it gets the closest neighbour.
  const focused = successor(paneCluster(state, focusedPane), otherBefore && !closing.has(otherBefore) ? otherBefore : null)
  const other = successor(otherBefore, focused)
  return {
    openedTabs,
    splitView: !!focused && !!other,
    activeClusterId: focused ?? other ?? openedTabs[0] ?? null,
    splitLeftClusterId: focusedPane === 'left' ? focused : other,
    splitRightClusterId: focusedPane === 'left' ? other : focused
  }
}

/**
 * Tab and split state from a restart. Pane ids that are not open tabs, or the same tab twice,
 * are dropped; a saved split whose pairing no longer holds is rebuilt from the tabs that are open.
 */
export function restoreTabs(saved: PersistedUiState): ClusterTabsState & { splitRatio: number } {
  const openedTabs = saved.openedTabs
  const opened = (id: string | null | undefined): string | null => (id && openedTabs.includes(id) ? id : null)
  const splitLeftClusterId = opened(saved.splitLeftClusterId)
  const right = opened(saved.splitRightClusterId)
  const tabs: ClusterTabsState = {
    openedTabs,
    activeClusterId: opened(saved.activeClusterId) ?? openedTabs[0] ?? null,
    splitView: false,
    splitLeftClusterId,
    splitRightClusterId: right !== splitLeftClusterId ? right : null,
    focusedSplitPane: saved.focusedSplitPane === 'right' ? 'right' : 'left'
  }
  const split = saved.splitView ? enterSplit(tabs) : null
  return { ...tabs, ...split, splitRatio: clampSplitRatio(saved.splitRatio) }
}

/** What is written to disk; the one list of persisted fields, shared by every writer. */
export function persistedUiState(
  state: ClusterTabsState & {
    activeView: PersistedUiState['activeView']
    splitSuspended: boolean
    splitRatio: number
    leftSidebarCollapsed: boolean
    resourceMenuCollapsed: boolean
  }
): PersistedUiState {
  return {
    openedTabs: state.openedTabs,
    activeClusterId: state.activeClusterId,
    activeView: state.activeView,
    // A split that only paused for a narrow window is still the user's choice.
    splitView: state.splitView || state.splitSuspended,
    splitLeftClusterId: state.splitLeftClusterId,
    splitRightClusterId: state.splitRightClusterId,
    focusedSplitPane: state.focusedSplitPane,
    splitRatio: state.splitRatio,
    leftSidebarCollapsed: state.leftSidebarCollapsed,
    resourceMenuCollapsed: state.resourceMenuCollapsed
  }
}
