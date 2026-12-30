import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultKeyboardShortcuts, matchesShortcut } from '@shared/types/keyboardShortcuts'
import type { PersistedClusterEntry, PersistedUiState } from '@shared/types/cluster'
import { applyDedupeResult } from '../clusterDedupe'
import { en } from '../i18n/locales/en'
import { tr } from '../i18n/locales/tr'
import { fitSplitRatio, isClusterVisible, persistedUiState } from './clusterSplit'
import { useClusterStore, type ClusterEntry } from './clusterStore'

const persisted = (id: string): PersistedClusterEntry => ({
  id,
  customName: id,
  contextName: id,
  source: { type: 'file', filePath: `/tmp/${id}` },
  isFavorite: false,
  selectedNamespace: 'ALL',
  selectedResourceKind: null
})

const cluster = (id: string): ClusterEntry => ({
  id,
  customName: id,
  contextName: id,
  source: { type: 'file', filePath: `/tmp/${id}` },
  isFavorite: false,
  status: 'idle',
  selectedNamespace: 'ALL',
  selectedResourceKind: null,
  openResourceKinds: [],
  openVirtualPages: [],
  selectedVirtualPage: null,
  resourceFocus: null,
  pendingNavigation: null
})

const store = () => useClusterStore.getState()

/** Single view with these tabs open; `active` defaults to the first. */
function open(tabs: string[], active: string = tabs[0]!, extraClusters: string[] = []): void {
  useClusterStore.setState({
    clusters: [...tabs, ...extraClusters].map(cluster),
    openedTabs: tabs,
    activeClusterId: active,
    activeView: 'tabs',
    splitView: false,
    splitLeftClusterId: null,
    splitRightClusterId: null,
    focusedSplitPane: 'left',
    splitRatio: 50,
    splitAllowed: true,
    splitSuspended: false,
    recentlyClosedTabs: []
  })
}

/** Split view showing `left` and `right`, with `focused` in front. */
function split(tabs: string[], left: string, right: string, focused: 'left' | 'right' = 'left'): void {
  open(tabs, focused === 'left' ? left : right)
  useClusterStore.setState({
    splitView: true,
    splitLeftClusterId: left,
    splitRightClusterId: right,
    focusedSplitPane: focused
  })
}

const panes = () => [store().splitLeftClusterId, store().splitRightClusterId]

/** What must hold whenever split is on. */
function expectSoundSplit(): void {
  const s = store()
  expect(s.splitView).toBe(true)
  expect(s.openedTabs).toContain(s.splitLeftClusterId)
  expect(s.openedTabs).toContain(s.splitRightClusterId)
  expect(s.splitLeftClusterId).not.toBe(s.splitRightClusterId)
  expect(s.activeClusterId).toBe(s.focusedSplitPane === 'left' ? s.splitLeftClusterId : s.splitRightClusterId)
}

const uiState = (patch: Partial<PersistedUiState>): PersistedUiState => ({
  openedTabs: [],
  activeClusterId: null,
  activeView: 'tabs',
  ...patch
})

beforeEach(() => open([]))

describe('split view: focus', () => {
  it('bug 1: focusing a pane makes its cluster the active one', () => {
    split(['a', 'b', 'c'], 'a', 'b', 'left')
    store().setFocusedSplitPane('right')
    expect(store().focusedSplitPane).toBe('right')
    expect(store().activeClusterId).toBe('b')
    expectSoundSplit()
  })

  it('bug 1: leaving split keeps the focused pane’s cluster in front', () => {
    split(['a', 'b', 'c'], 'a', 'b', 'left')
    store().setFocusedSplitPane('right')
    store().disableSplitView()
    expect(store().splitView).toBe(false)
    expect(store().activeClusterId).toBe('b')
  })

  it('bug 1: focusing the pane that already has focus changes nothing', () => {
    split(['a', 'b'], 'a', 'b', 'left')
    const before = store()
    store().setFocusedSplitPane('left')
    expect(store()).toBe(before)
  })
})

describe('split view: opening clusters', () => {
  it('bug 2: openClusterTab shows the cluster in the focused pane', () => {
    split(['a', 'b'], 'a', 'b', 'right')
    useClusterStore.setState({ clusters: ['a', 'b', 'c'].map(cluster) })
    store().openClusterTab('c')
    expect(store().openedTabs).toEqual(['a', 'b', 'c'])
    expect(panes()).toEqual(['a', 'c'])
    expectSoundSplit()
  })

  it('bug 2: a cluster already shown in the other pane gets focus instead of a second copy', () => {
    split(['a', 'b'], 'a', 'b', 'right')
    store().openClusterTab('a')
    expect(panes()).toEqual(['a', 'b'])
    expect(store().focusedSplitPane).toBe('left')
    expectSoundSplit()
  })

  it('bug 2: reopenClosedTab shows the reopened cluster in the focused pane', () => {
    split(['a', 'b', 'c'], 'a', 'b', 'left')
    store().closeClusterTab('c')
    store().reopenClosedTab()
    expect(panes()).toEqual(['c', 'b'])
    expectSoundSplit()
  })

  it('bug 2: navigateToResource shows the cluster in the focused pane', () => {
    split(['a', 'b'], 'a', 'b', 'left')
    useClusterStore.setState({ clusters: ['a', 'b', 'c'].map(cluster) })
    store().navigateToResource('c', { kind: 'Pods', namespace: 'default', name: 'web-0' })
    expect(panes()).toEqual(['c', 'b'])
    expectSoundSplit()
  })

  it('bug 2: every other navigation into a cluster lands in a pane too', () => {
    const navigations: Array<(id: string) => void> = [
      (id) => store().applyMollyClusterNav(id, { kind: 'Pods', name: 'web-0' }),
      (id) => store().applyMollyClusterNav(id, { kind: 'Pods' }),
      (id) => store().applyMollyClusterNav(id, { virtualPage: 'helmCharts' }),
      (id) => store().applyMollyClusterNav(id, {}),
      (id) => store().navigateToHelmRelease(id, 'default', 'web'),
      (id) =>
        store().navigateToDynamicResource(id, {
          apiVersion: 'v1',
          kind: 'Widget',
          plural: 'widgets',
          namespace: 'default',
          name: 'w',
          namespaced: true
        }),
      (id) => store().navigateToCrd(id, 'widgets.example.com')
    ]
    for (const navigate of navigations) {
      split(['a', 'b'], 'a', 'b', 'right')
      useClusterStore.setState({ clusters: ['a', 'b', 'c'].map(cluster) })
      navigate('c')
      expect(panes()).toEqual(['a', 'c'])
      expectSoundSplit()
    }
  })

  it('opening a cluster outside split only changes the active tab', () => {
    open(['a', 'b'], 'a', ['c'])
    store().openClusterTab('c')
    expect(store().activeClusterId).toBe('c')
    expect(store().splitView).toBe(false)
  })
})

describe('split view: removed clusters', () => {
  it('bug 3: removing a cluster shown in a pane refills that pane', () => {
    split(['a', 'b', 'c'], 'a', 'b', 'left')
    store().removeCluster('b')
    expect(store().clusters.map((c) => c.id)).toEqual(['a', 'c'])
    expect(panes()).toEqual(['a', 'c'])
    expect(store().recentlyClosedTabs).not.toContain('b')
    expectSoundSplit()
  })

  it('bug 3: removing a pane’s cluster with no other tab to show leaves split', () => {
    split(['a', 'b'], 'a', 'b', 'right')
    store().removeCluster('b')
    expect(store().splitView).toBe(false)
    expect(store().activeClusterId).toBe('a')
    expect(panes()).not.toContain('b')
  })

  it('bug 3: a stale pane id does not survive a restart', () => {
    store().hydrateUiState(
      uiState({
        openedTabs: ['a'],
        activeClusterId: 'a',
        splitView: true,
        splitLeftClusterId: 'a',
        splitRightClusterId: 'gone'
      })
    )
    expect(store().splitView).toBe(false)
    expect(panes()).not.toContain('gone')
    expect(store().activeClusterId).toBe('a')
  })

  it('bug 3: the same cluster in both panes does not survive a restart', () => {
    store().hydrateUiState(
      uiState({
        openedTabs: ['a', 'b'],
        activeClusterId: 'a',
        splitView: true,
        splitLeftClusterId: 'a',
        splitRightClusterId: 'a'
      })
    )
    expectSoundSplit()
    expect(panes()).toEqual(['a', 'b'])
  })

  it('a valid split comes back from a restart as it was', () => {
    store().hydrateUiState(
      uiState({
        openedTabs: ['a', 'b', 'c'],
        activeClusterId: 'c',
        splitView: true,
        splitLeftClusterId: 'a',
        splitRightClusterId: 'c',
        focusedSplitPane: 'right'
      })
    )
    expect(panes()).toEqual(['a', 'c'])
    expect(store().focusedSplitPane).toBe('right')
    expectSoundSplit()
  })
})

describe('split view: closing tabs', () => {
  it('bug 4: closing the focused pane’s cluster keeps the active cluster in a pane', () => {
    split(['x', 'l', 'r', 'y'], 'l', 'r', 'right')
    store().closeClusterTab('r')
    expect(panes()).toEqual(['l', 'y'])
    expect(store().activeClusterId).toBe('y')
    expect(store().focusedSplitPane).toBe('right')
    expectSoundSplit()
  })

  it('bug 4: closing the other pane’s cluster leaves the focused one active', () => {
    split(['x', 'l', 'r', 'y'], 'l', 'r', 'right')
    store().closeClusterTab('l')
    // The right neighbour 'r' is already in the other pane, so the next one along takes over.
    expect(panes()).toEqual(['y', 'r'])
    expect(store().activeClusterId).toBe('r')
    expectSoundSplit()
  })

  it('bug 4: closing a tab outside the panes changes neither pane', () => {
    split(['x', 'l', 'r', 'y'], 'l', 'r', 'left')
    store().closeClusterTab('y')
    expect(panes()).toEqual(['l', 'r'])
    expectSoundSplit()
  })

  it('bug 4: closing both panes’ clusters refills both from what is left', () => {
    split(['x', 'l', 'r', 'y'], 'l', 'r', 'left')
    store().closeClusterTabs(['l', 'r'])
    expect(store().openedTabs).toEqual(['x', 'y'])
    expectSoundSplit()
  })

  it('bug 4: split ends when fewer than two tabs remain, showing the one that is left', () => {
    split(['l', 'r'], 'l', 'r', 'right')
    store().closeClusterTab('r')
    expect(store().splitView).toBe(false)
    expect(store().activeClusterId).toBe('l')
    expect(store().recentlyClosedTabs).toEqual(['r'])
  })

  it('closing the active tab outside split activates its right neighbour, else its left', () => {
    open(['a', 'b', 'c'], 'b')
    store().closeClusterTab('b')
    expect(store().activeClusterId).toBe('c')
    store().closeClusterTab('c')
    expect(store().activeClusterId).toBe('a')
    store().closeClusterTab('a')
    expect(store().activeClusterId).toBeNull()
  })
})

describe('split view: live panes', () => {
  it('bug 5: a cluster shown in either pane is visible, the focused one is active', () => {
    split(['a', 'b', 'c'], 'a', 'b', 'left')
    expect(isClusterVisible(store(), 'a')).toBe(true)
    expect(isClusterVisible(store(), 'b')).toBe(true)
    expect(isClusterVisible(store(), 'c')).toBe(false)
    expect(store().activeClusterId).toBe('a')
  })

  it('bug 5: outside split only the active cluster is visible', () => {
    open(['a', 'b'], 'b')
    expect(isClusterVisible(store(), 'b')).toBe(true)
    expect(isClusterVisible(store(), 'a')).toBe(false)
  })
})

describe('split view: ratio', () => {
  it('bug 6: the split ratio is kept between 20 and 80 percent', () => {
    store().setSplitRatio(95)
    expect(store().splitRatio).toBe(80)
    store().setSplitRatio(3)
    expect(store().splitRatio).toBe(20)
    store().setSplitRatio(37.46)
    expect(store().splitRatio).toBe(37.5)
  })

  it('bug 6: the split ratio is persisted and restored', () => {
    store().setSplitRatio(35)
    expect(persistedUiState(store()).splitRatio).toBe(35)
    open([])
    store().hydrateUiState(uiState({ splitRatio: 35 }))
    expect(store().splitRatio).toBe(35)
  })

  it('bug 6: a missing or unusable stored ratio falls back to an even split', () => {
    store().hydrateUiState(uiState({}))
    expect(store().splitRatio).toBe(50)
    store().hydrateUiState(uiState({ splitRatio: Number.NaN }))
    expect(store().splitRatio).toBe(50)
    store().hydrateUiState(uiState({ splitRatio: 999 }))
    expect(store().splitRatio).toBe(80)
  })

  it('bug 6: a ratio saved in a wide window is fitted so neither pane starts below its minimum', () => {
    // 20 % of 1000 px would be 200 px; the 360 px minimum is 36 %.
    expect(fitSplitRatio(20, 1000, 360)).toBe(36)
    expect(fitSplitRatio(80, 1000, 360)).toBe(64)
    expect(fitSplitRatio(45, 1000, 360)).toBe(45)
    // Too narrow for two minimum panes: an even share. Not measured yet: the stored ratio.
    expect(fitSplitRatio(20, 600, 360)).toBe(50)
    expect(fitSplitRatio(20, 0, 360)).toBe(20)
  })
})

describe('split view: dropped duplicates', () => {
  it('bug 3: a duplicate cluster dropped by dedupe leaves its split pane', () => {
    const saved: PersistedUiState[] = []
    vi.stubGlobal('api', { uiState: { set: (state: PersistedUiState) => saved.push(state) } })
    split(['a', 'b', 'c'], 'a', 'b', 'right')
    applyDedupeResult({ clusters: [persisted('a'), persisted('c')] })
    vi.unstubAllGlobals()

    expect(store().clusters.map((c) => c.id)).toEqual(['a', 'c'])
    expect(panes()).toEqual(['a', 'c'])
    expectSoundSplit()
    expect(saved.at(-1)).toMatchObject({ openedTabs: ['a', 'c'], splitRightClusterId: 'c', splitView: true })
  })
})

describe('split view: labels and keys', () => {
  // The pane draws these keys; SplitClusterPane.test.tsx checks the rendered label.
  it('bug 7: the pane side labels exist in English and Turkish', () => {
    expect(en.resourceNav.paneLeft).toBe('Left')
    expect(en.resourceNav.paneRight).toBe('Right')
    expect(tr.resourceNav?.paneLeft).toBe('Sol')
    expect(tr.resourceNav?.paneRight).toBe('Sağ')
  })

  it('bug 8: Ctrl+Tab and Ctrl+Shift+Tab match the tab keys without Cmd', () => {
    const ctrlTab = { key: 'Tab', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false }
    expect(matchesShortcut(ctrlTab, defaultKeyboardShortcuts.nextClusterTab)).toBe(true)
    expect(matchesShortcut({ ...ctrlTab, shiftKey: true }, defaultKeyboardShortcuts.prevClusterTab)).toBe(true)
  })

  it('bug 8: stepping through tabs in split focuses a pane or fills the focused one', () => {
    split(['a', 'b', 'c'], 'a', 'b', 'left')
    store().activateAdjacentTab(1)
    expect(store().focusedSplitPane).toBe('right')
    expect(panes()).toEqual(['a', 'b'])
    store().activateAdjacentTab(1)
    expect(panes()).toEqual(['a', 'c'])
    expectSoundSplit()
  })
})

describe('split view: entering and leaving', () => {
  it('entering split puts the active tab beside its neighbour in the tab strip', () => {
    open(['a', 'b', 'c'], 'b')
    store().enableSplitView()
    expect(panes()).toEqual(['b', 'c'])
    expectSoundSplit()

    open(['a', 'b', 'c'], 'c')
    store().enableSplitView()
    expect(panes()).toEqual(['c', 'b'])
    expectSoundSplit()
  })

  it('entering split needs two open tabs', () => {
    open(['a'])
    store().enableSplitView()
    expect(store().splitView).toBe(false)
  })

  it('entering split again brings back the last pairing when the active tab is part of it', () => {
    open(['a', 'b', 'c'], 'a')
    store().openInSplitPane('c', 'right')
    expect(panes()).toEqual(['a', 'c'])
    store().disableSplitView()
    expect(store().activeClusterId).toBe('c')
    store().enableSplitView()
    expect(panes()).toEqual(['a', 'c'])
    expect(store().focusedSplitPane).toBe('right')
    expectSoundSplit()
  })

  it('a pairing whose tab was closed is not brought back', () => {
    split(['a', 'b', 'c'], 'a', 'c', 'left')
    store().disableSplitView()
    store().closeClusterTab('c')
    store().enableSplitView()
    expect(panes()).toEqual(['a', 'b'])
    expectSoundSplit()
  })

  it('moving a cluster to the other pane swaps the panes', () => {
    split(['c', 'a', 'b'], 'a', 'b', 'left')
    store().openInSplitPane('a', 'right')
    expect(panes()).toEqual(['b', 'a'])
    expect(store().focusedSplitPane).toBe('right')
    expectSoundSplit()
  })

  it('a narrow window pauses split and a wide one restores the same panes', () => {
    split(['a', 'b', 'c'], 'c', 'a', 'right')
    store().setSplitAllowed(false)
    expect(store().splitView).toBe(false)
    expect(store().activeClusterId).toBe('a')
    // Still the user's choice, so a restart in a wide window splits again.
    expect(persistedUiState(store()).splitView).toBe(true)

    store().setSplitAllowed(true)
    expect(panes()).toEqual(['c', 'a'])
    expect(store().focusedSplitPane).toBe('right')
    expectSoundSplit()
  })

  it('split cannot be turned on while the window is too narrow', () => {
    open(['a', 'b'])
    store().setSplitAllowed(false)
    store().enableSplitView()
    store().openInSplitPane('b', 'right')
    expect(store().splitView).toBe(false)
    store().setSplitAllowed(true)
    expect(store().splitView).toBe(false)
  })

  it('leaving split by hand is not undone by widening the window', () => {
    split(['a', 'b'], 'a', 'b')
    store().setSplitAllowed(false)
    store().disableSplitView()
    store().setSplitAllowed(true)
    expect(store().splitView).toBe(false)
    expect(persistedUiState(store()).splitView).toBe(false)
  })

  it('a split restored into a narrow window waits for room', () => {
    store().setSplitAllowed(false)
    store().hydrateUiState(
      uiState({
        openedTabs: ['a', 'b'],
        activeClusterId: 'b',
        splitView: true,
        splitLeftClusterId: 'a',
        splitRightClusterId: 'b',
        focusedSplitPane: 'right'
      })
    )
    expect(store().splitView).toBe(false)
    expect(store().activeClusterId).toBe('b')
    store().setSplitAllowed(true)
    expect(panes()).toEqual(['a', 'b'])
    expectSoundSplit()
  })
})
