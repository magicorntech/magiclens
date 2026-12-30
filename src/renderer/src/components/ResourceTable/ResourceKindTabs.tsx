import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Modal, Splitter, message } from 'antd'
import { useTranslation } from 'react-i18next'
import { Columns2, PanelLeft, PanelRight } from 'lucide-react'
import type { ResourceKind } from '@shared/resourceKinds'
import type { VirtualPageKey } from '@shared/types/navigation'
import { formatNamespaceSelectionLabel } from '@shared/namespaceSelection'
import { useClusterStore } from '../../stores/clusterStore'
import {
  isSplittableVirtualPage,
  sortResourceKinds,
  type ResourceTabPreferences
} from '../../utils/resourceTabPreferences'
import { RESOURCE_TAB_SPLIT_PANEL_MIN_PX } from '../../constants/clusterSplitLimits'
import { canUseSplitLayouts, useLayoutMode } from '../../hooks/useLayoutMode'
import { Icon } from '../ui/Icon'
import { ResourceTable } from './ResourceTable'
import { ResourceKindTabBar, type ResourceTabContextActions } from './ResourceKindTabBar'
import { EmptyState } from './EmptyErrorStates'
import { ResourceToolbarSlotContext } from './resourceToolbarSlot'
import { CLUSTER_APP_PAGES, isClusterAppPage } from '../Apps/ClusterAppPage'
import { clusterAppHostMounted } from '../Apps/clusterAppPartition'

type SplitPaneSide = 'left' | 'right'

type SplitPaneTarget =
  | { type: 'kind'; kind: ResourceKind }
  | { type: 'virtual'; page: VirtualPageKey }

function sameSplitTarget(a: SplitPaneTarget, b: SplitPaneTarget): boolean {
  if (a.type !== b.type) return false
  return a.type === 'kind' ? a.kind === (b as typeof a).kind : a.page === (b as typeof a).page
}

function resolveSplitPane(
  prefs: ResourceTabPreferences,
  pane: SplitPaneSide,
  openVirtualPages: VirtualPageKey[],
  openKinds: ResourceKind[]
): SplitPaneTarget | null {
  const page = pane === 'left' ? prefs.splitLeftPage : prefs.splitRightPage
  if (page && isSplittableVirtualPage(page) && openVirtualPages.includes(page)) {
    return { type: 'virtual', page }
  }
  const kind = pane === 'left' ? prefs.splitLeftKind : prefs.splitRightKind
  if (kind && openKinds.includes(kind)) return { type: 'kind', kind }
  return null
}

function splitTargetPatch(pane: SplitPaneSide, target: SplitPaneTarget): Partial<ResourceTabPreferences> {
  if (pane === 'left') {
    return target.type === 'virtual'
      ? { splitLeftPage: target.page }
      : { splitLeftPage: null, splitLeftKind: target.kind }
  }
  return target.type === 'virtual'
    ? { splitRightPage: target.page }
    : { splitRightPage: null, splitRightKind: target.kind }
}

interface ResourceKindTabsProps {
  clusterId: string
  namespace: string
  openResourceKinds: ResourceKind[]
  selectedResourceKind: ResourceKind | null
  openVirtualPages?: VirtualPageKey[]
  selectedVirtualPage?: VirtualPageKey | null
  renderVirtualPage?: (page: VirtualPageKey) => React.ReactNode
}

export function ResourceKindTabs({
  clusterId,
  namespace,
  openResourceKinds,
  selectedResourceKind,
  openVirtualPages = [],
  selectedVirtualPage = null,
  renderVirtualPage
}: ResourceKindTabsProps): React.JSX.Element {
  const { t } = useTranslation()
  const [toolbarSlot, setToolbarSlot] = useState<HTMLDivElement | null>(null)
  const cluster = useClusterStore((s) => s.clusters.find((c) => c.id === clusterId))
  const setSelectedResourceKind = useClusterStore((s) => s.setSelectedResourceKind)
  const setSelectedNamespace = useClusterStore((s) => s.setSelectedNamespace)
  const closeResourceKind = useClusterStore((s) => s.closeResourceKind)
  const closeAllResourceKinds = useClusterStore((s) => s.closeAllResourceKinds)
  const openResourceKind = useClusterStore((s) => s.openResourceKind)
  const openVirtualPage = useClusterStore((s) => s.openVirtualPage)
  const setSelectedVirtualPage = useClusterStore((s) => s.setSelectedVirtualPage)
  const closeVirtualPage = useClusterStore((s) => s.closeVirtualPage)
  const reorderVirtualPages = useClusterStore((s) => s.reorderVirtualPages)
  const reorderResourceKinds = useClusterStore((s) => s.reorderResourceKinds)
  const getResourceTabPrefs = useClusterStore((s) => s.getResourceTabPrefs)
  const updateResourceTabPrefs = useClusterStore((s) => s.updateResourceTabPrefs)
  // Deferred like the view itself (ClusterTabBar): on a tab click this view stays on screen until
  // the next one is ready, and telling its lists they went idle would rebuild them for nothing.
  const isClusterActive = useDeferredValue(useClusterStore((s) => s.activeClusterId === clusterId))
  const layoutMode = useLayoutMode()
  const allowResourceSplit = canUseSplitLayouts(layoutMode)

  const [, forceRender] = useState(0)

  const prefs = getResourceTabPrefs(clusterId)
  const orderedKinds = useMemo(
    () => sortResourceKinds(openResourceKinds, prefs.pinned),
    [openResourceKinds, prefs.pinned]
  )

  const showingVirtual = selectedVirtualPage != null && openVirtualPages.includes(selectedVirtualPage)
  // Heal desync: selected virtual page missing from open list → show empty / black content.
  useEffect(() => {
    if (selectedVirtualPage && !openVirtualPages.includes(selectedVirtualPage)) {
      openVirtualPage(clusterId, selectedVirtualPage)
    }
  }, [clusterId, selectedVirtualPage, openVirtualPages, openVirtualPage])

  // Heal: selected kind missing from open tabs, or nothing at all selected → never leave blank pane.
  useEffect(() => {
    if (showingVirtual) return
    if (selectedResourceKind && !openResourceKinds.includes(selectedResourceKind)) {
      openResourceKind(clusterId, selectedResourceKind)
      return
    }
    if (
      !selectedResourceKind &&
      openResourceKinds.length === 0 &&
      openVirtualPages.length === 0 &&
      !selectedVirtualPage
    ) {
      openResourceKind(clusterId, 'Pods')
    }
  }, [
    clusterId,
    showingVirtual,
    selectedResourceKind,
    openResourceKinds,
    openVirtualPages.length,
    selectedVirtualPage,
    openResourceKind
  ])

  const activeKind = showingVirtual ? null : (selectedResourceKind ?? orderedKinds[0] ?? null)
  const keptAppPages = useMemo(
    () => CLUSTER_APP_PAGES.filter((page) => openVirtualPages.includes(page) || selectedVirtualPage === page),
    [openVirtualPages, selectedVirtualPage]
  )

  useEffect(() => {
    if (showingVirtual) return
    if (!selectedResourceKind && orderedKinds.length > 0) {
      setSelectedResourceKind(clusterId, orderedKinds[0])
    }
  }, [clusterId, selectedResourceKind, orderedKinds, setSelectedResourceKind, showingVirtual])

  useEffect(() => {
    if (orderedKinds.length > 0 && orderedKinds.join(',') !== openResourceKinds.join(',')) {
      reorderResourceKinds(clusterId, orderedKinds)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!allowResourceSplit && prefs.splitView) {
      updateResourceTabPrefs(clusterId, { splitView: false })
    }
  }, [allowResourceSplit, clusterId, prefs.splitView, updateResourceTabPrefs])

  const splittablePages = useMemo(
    () => openVirtualPages.filter(isSplittableVirtualPage),
    [openVirtualPages]
  )
  const splitCandidateCount = orderedKinds.length + splittablePages.length

  const selectionRef = useRef({ page: selectedVirtualPage, kind: selectedResourceKind })
  useEffect(() => {
    const prev = selectionRef.current
    selectionRef.current = { page: selectedVirtualPage, kind: selectedResourceKind }
    if (prev.page === selectedVirtualPage && prev.kind === selectedResourceKind) return
    if (!prefs.splitView || !allowResourceSplit) return
    if (selectedVirtualPage && !isSplittableVirtualPage(selectedVirtualPage)) return

    const pane = prefs.focusedSplitPane
    if (selectedVirtualPage && isSplittableVirtualPage(selectedVirtualPage)) {
      const owner: SplitPaneSide | null =
        prefs.splitLeftPage === selectedVirtualPage
          ? 'left'
          : prefs.splitRightPage === selectedVirtualPage
            ? 'right'
            : null
      if (owner) {
        if (prefs.focusedSplitPane !== owner) {
          updateResourceTabPrefs(clusterId, { focusedSplitPane: owner })
          forceRender((n) => n + 1)
        }
        return
      }
      updateResourceTabPrefs(clusterId, splitTargetPatch(pane, { type: 'virtual', page: selectedVirtualPage }))
      forceRender((n) => n + 1)
      return
    }

    if (selectedVirtualPage || !selectedResourceKind || !openResourceKinds.includes(selectedResourceKind)) return
    const leftShows = !prefs.splitLeftPage && prefs.splitLeftKind === selectedResourceKind
    const rightShows = !prefs.splitRightPage && prefs.splitRightKind === selectedResourceKind
    if (leftShows || rightShows) {
      const owner: SplitPaneSide = leftShows ? 'left' : 'right'
      if (prefs.focusedSplitPane !== owner) {
        updateResourceTabPrefs(clusterId, { focusedSplitPane: owner })
        forceRender((n) => n + 1)
      }
      return
    }
    updateResourceTabPrefs(clusterId, splitTargetPatch(pane, { type: 'kind', kind: selectedResourceKind }))
    forceRender((n) => n + 1)
  }, [
    allowResourceSplit,
    clusterId,
    openResourceKinds,
    prefs.focusedSplitPane,
    prefs.splitLeftKind,
    prefs.splitLeftPage,
    prefs.splitRightKind,
    prefs.splitRightPage,
    prefs.splitView,
    selectedResourceKind,
    selectedVirtualPage,
    updateResourceTabPrefs
  ])

  if (orderedKinds.length === 0 && openVirtualPages.length === 0) {
    return <EmptyState />
  }

  const splitLeftKind = prefs.splitLeftKind ?? selectedResourceKind ?? orderedKinds[0]
  const splitRightKind =
    prefs.splitRightKind ??
    (splitLeftKind ? orderedKinds.find((k) => k !== splitLeftKind) : undefined) ??
    orderedKinds[0]

  const closableKinds = orderedKinds.filter((kind) => !prefs.pinned.includes(kind))
  const splitTabKinds = [splitLeftKind, splitRightKind].filter((k): k is ResourceKind => !!k)
  const closableSplitKinds = splitTabKinds.filter((kind) => !prefs.pinned.includes(kind))

  function refreshPrefs(): void {
    forceRender((n) => n + 1)
  }

  function togglePin(kind: ResourceKind): void {
    const nextPinned = prefs.pinned.includes(kind)
      ? prefs.pinned.filter((k) => k !== kind)
      : [...prefs.pinned, kind]
    updateResourceTabPrefs(clusterId, { pinned: nextPinned })
    reorderResourceKinds(clusterId, sortResourceKinds(openResourceKinds, nextPinned))
    refreshPrefs()
  }

  function toggleFavorite(kind: ResourceKind): void {
    const nextFavorites = prefs.favorites.includes(kind)
      ? prefs.favorites.filter((k) => k !== kind)
      : [...prefs.favorites, kind]
    updateResourceTabPrefs(clusterId, { favorites: nextFavorites })
    refreshPrefs()
  }

  function handleReorderPinned(nextPinned: ResourceKind[]): void {
    const unpinned = orderedKinds.filter((k) => !prefs.pinned.includes(k))
    // `orderedKinds` derives pinned order from `prefs.pinned` (see sortResourceKinds), not from
    // openResourceKinds — so persisting only the tab order would be discarded on the next render.
    // `nextPinned` covers just the open pinned tabs; keep pinned-but-closed kinds so they stay pinned.
    const closedPinned = prefs.pinned.filter((k) => !nextPinned.includes(k))
    updateResourceTabPrefs(clusterId, { pinned: [...nextPinned, ...closedPinned] })
    reorderResourceKinds(clusterId, [...nextPinned, ...unpinned])
    refreshPrefs()
  }

  /**
   * Unpinned resource tabs and virtual-page tabs live in one draggable group, so a reorder
   * yields a mixed id list. Persist it as the cross-type display order, then push each type's
   * relative order back into its own store array so the rest of the app stays consistent.
   */
  function handleReorderMergedTabs(nextIds: string[]): void {
    updateResourceTabPrefs(clusterId, { tabOrder: nextIds })

    const pinned = orderedKinds.filter((k) => prefs.pinned.includes(k))
    const nextUnpinned = nextIds
      .filter((id) => id.startsWith('kind:'))
      .map((id) => id.slice('kind:'.length) as ResourceKind)
    reorderResourceKinds(clusterId, [...pinned, ...nextUnpinned])

    const nextVirtual = nextIds
      .filter((id) => id.startsWith('virtual:'))
      .map((id) => id.slice('virtual:'.length) as VirtualPageKey)
    reorderVirtualPages(clusterId, nextVirtual)

    refreshPrefs()
  }

  function handleTabSelect(kind: ResourceKind): void {
    if (prefs.splitView) {
      if (prefs.focusedSplitPane === 'left') {
        updateResourceTabPrefs(clusterId, { splitLeftKind: kind })
      } else {
        updateResourceTabPrefs(clusterId, { splitRightKind: kind })
      }
      refreshPrefs()
    }
    setSelectedResourceKind(clusterId, kind)
  }

  function handlePaneTabSelect(kind: ResourceKind, pane: 'left' | 'right'): void {
    openTargetInPane({ type: 'kind', kind }, pane)
  }

  function handleCloseTab(kind: ResourceKind): void {
    if (prefs.pinned.includes(kind)) {
      message.info('Unpin this tab before closing it')
      return
    }
    closeResourceKind(clusterId, kind)
    refreshPrefs()
  }

  function handleCloseOthers(keep: ResourceKind): void {
    const toClose = orderedKinds.filter((k) => k !== keep && !prefs.pinned.includes(k))
    if (toClose.length === 0) {
      message.info('No other closable tabs')
      return
    }
    for (const kind of toClose) closeResourceKind(clusterId, kind)
    setSelectedResourceKind(clusterId, keep)
    refreshPrefs()
  }

  function handleCloseToRight(from: ResourceKind): void {
    const index = orderedKinds.indexOf(from)
    if (index < 0) return
    const toClose = orderedKinds.slice(index + 1).filter((k) => !prefs.pinned.includes(k))
    if (toClose.length === 0) {
      message.info('No closable tabs to the right')
      return
    }
    for (const kind of toClose) closeResourceKind(clusterId, kind)
    refreshPrefs()
  }

  function handleCloseAllTabs(): void {
    if (closableKinds.length === 0) {
      message.info('All open tabs are pinned')
      return
    }
    Modal.confirm({
      title: 'Close all resource tabs?',
      content: `Close ${closableKinds.length} tab(s)? Pinned tabs will stay open.`,
      okText: 'Close all',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: () => {
        closeAllResourceKinds(clusterId)
        refreshPrefs()
      }
    })
  }

  function handleCloseSplitTabs(): void {
    if (closableSplitKinds.length === 0) {
      message.info('Split tabs are pinned')
      return
    }
    Modal.confirm({
      title: 'Close both split tabs?',
      content: `Close ${closableSplitKinds.map(String).join(' and ')}? Pinned tabs stay open.`,
      okText: 'Close',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: () => {
        for (const kind of closableSplitKinds) closeResourceKind(clusterId, kind)
        updateResourceTabPrefs(clusterId, { splitView: false })
        refreshPrefs()
      }
    })
  }

  function collectSplitTargets(): SplitPaneTarget[] {
    return [
      ...splittablePages.map((page) => ({ type: 'virtual' as const, page })),
      ...orderedKinds.map((kind) => ({ type: 'kind' as const, kind }))
    ]
  }

  function openTargetInPane(target: SplitPaneTarget, pane: SplitPaneSide): void {
    const otherPane: SplitPaneSide = pane === 'left' ? 'right' : 'left'
    const existing = resolveSplitPane(prefs, otherPane, openVirtualPages, orderedKinds)
    let other = existing
    if (!prefs.splitView || !other) {
      const different = collectSplitTargets().find((item) => !sameSplitTarget(item, target)) ?? null
      if (!different && !other) {
        message.info('Open at least two tabs to split')
        return
      }
      other = different ?? other
    }
    updateResourceTabPrefs(clusterId, {
      splitView: true,
      focusedSplitPane: pane,
      ...splitTargetPatch(pane, target),
      ...(other ? splitTargetPatch(otherPane, other) : {}),
      splitLeftNamespace: prefs.splitLeftNamespace ?? namespace,
      splitRightNamespace: prefs.splitRightNamespace ?? namespace
    })
    if (target.type === 'virtual') setSelectedVirtualPage(clusterId, target.page)
    else setSelectedResourceKind(clusterId, target.kind)
    refreshPrefs()
  }

  function toggleSplitView(): void {
    if (prefs.splitView) {
      const focused = resolveSplitPane(prefs, prefs.focusedSplitPane, openVirtualPages, orderedKinds)
      if (focused?.type === 'virtual') {
        setSelectedVirtualPage(clusterId, focused.page)
      } else if (focused?.type === 'kind') {
        const focusedNs =
          prefs.focusedSplitPane === 'left'
            ? (prefs.splitLeftNamespace ?? namespace)
            : (prefs.splitRightNamespace ?? namespace)
        setSelectedNamespace(clusterId, focusedNs)
        setSelectedResourceKind(clusterId, focused.kind)
      }
      updateResourceTabPrefs(clusterId, { splitView: false })
      refreshPrefs()
      return
    }
    const current: SplitPaneTarget | null =
      selectedVirtualPage && isSplittableVirtualPage(selectedVirtualPage)
        ? { type: 'virtual', page: selectedVirtualPage }
        : selectedResourceKind
          ? { type: 'kind', kind: selectedResourceKind }
          : (collectSplitTargets()[0] ?? null)
    if (!current) {
      message.info('Open at least two tabs to split')
      return
    }
    openTargetInPane(current, 'left')
  }

  function openInPane(kind: ResourceKind, pane: 'left' | 'right'): void {
    openTargetInPane({ type: 'kind', kind }, pane)
  }

  function handlePaneNamespaceChange(pane: 'left' | 'right', ns: string): void {
    updateResourceTabPrefs(
      clusterId,
      pane === 'left' ? { splitLeftNamespace: ns } : { splitRightNamespace: ns }
    )
    if (prefs.focusedSplitPane === pane) {
      setSelectedNamespace(clusterId, ns)
    }
    refreshPrefs()
  }

  function focusPane(pane: SplitPaneSide): void {
    const target = resolveSplitPane(prefs, pane, openVirtualPages, orderedKinds)
    if (!target) return
    updateResourceTabPrefs(clusterId, { focusedSplitPane: pane })
    if (target.type === 'virtual') {
      setSelectedVirtualPage(clusterId, target.page)
    } else {
      const paneNs =
        pane === 'left'
          ? (prefs.splitLeftNamespace ?? namespace)
          : (prefs.splitRightNamespace ?? namespace)
      setSelectedNamespace(clusterId, paneNs)
      setSelectedResourceKind(clusterId, target.kind)
    }
    refreshPrefs()
  }

  const tabActiveKey =
    showingVirtual
      ? null
      : prefs.splitView && allowResourceSplit
        ? prefs.focusedSplitPane === 'left'
          ? splitLeftKind
          : splitRightKind
        : activeKind

  const contextActions: ResourceTabContextActions = {
    onClose: handleCloseTab,
    onCloseOthers: handleCloseOthers,
    onCloseAll: handleCloseAllTabs,
    onCloseToRight: handleCloseToRight,
    onCloseSplitTabs: handleCloseSplitTabs,
    onTogglePin: togglePin,
    onToggleFavorite: toggleFavorite,
    onToggleSplit: toggleSplitView,
    onOpenInLeftPane: (kind) => openInPane(kind, 'left'),
    onOpenInRightPane: (kind) => openInPane(kind, 'right'),
    onSplitWithVirtual: (page) => openTargetInPane({ type: 'virtual', page }, 'left'),
    onOpenVirtualInPane: (page, pane) => openTargetInPane({ type: 'virtual', page }, pane),
    onCloseVirtual: (page) => closeVirtualPage(clusterId, page),
    allowSplit: allowResourceSplit && splitCandidateCount >= 1,
    splitCandidateCount,
    splitActive: Boolean(prefs.splitView && allowResourceSplit),
    canCloseAll: closableKinds.length > 0,
    canCloseSplitTabs: Boolean(prefs.splitView && closableSplitKinds.length > 0),
    pinnedKinds: prefs.pinned,
    favoriteKinds: prefs.favorites,
    orderedKinds
  }

  const tabBarExtra =
    allowResourceSplit && (prefs.splitView || splitCandidateCount >= 2) ? (
      <div className="ml-resource-tab-extra ml-action-bar ml-action-bar--end">
        <div className="ml-action-group ml-action-group--end ml-resource-tab-extra__tools">
          {prefs.splitView ? (
            <>
              <button
                type="button"
                className={`ml-icon-btn ml-resource-tab-tool${prefs.focusedSplitPane === 'left' ? ' ml-icon-btn--active' : ''}`}
                onClick={() => focusPane('left')}
                aria-label="Focus left pane"
                title="Left pane"
              >
                <Icon icon={PanelLeft} variant="micro" />
              </button>
              <button
                type="button"
                className={`ml-icon-btn ml-resource-tab-tool${prefs.focusedSplitPane === 'right' ? ' ml-icon-btn--active' : ''}`}
                onClick={() => focusPane('right')}
                aria-label="Focus right pane"
                title="Right pane"
              >
                <Icon icon={PanelRight} variant="micro" />
              </button>
            </>
          ) : null}
          <button
            type="button"
            className={`ml-icon-btn ml-resource-tab-tool${prefs.splitView ? ' ml-icon-btn--active' : ''}`}
            onClick={toggleSplitView}
            aria-label={prefs.splitView ? 'Exit split view' : 'Split view'}
            title={prefs.splitView ? 'Exit split view' : 'Split view'}
          >
            <Icon icon={Columns2} variant="micro" />
          </button>
        </div>
      </div>
    ) : null

  const splitToggleExtra = (
    <div className="ml-resource-tab-extra ml-action-bar ml-action-bar--end">
      <div className="ml-action-group ml-action-group--end ml-resource-tab-extra__tools">
        <button
          type="button"
          className="ml-icon-btn ml-resource-tab-tool ml-icon-btn--active"
          onClick={toggleSplitView}
          aria-label="Exit split view"
          title="Exit split view"
        >
          <Icon icon={Columns2} variant="micro" />
        </button>
      </div>
    </div>
  )

  const leftNamespace = prefs.splitLeftNamespace ?? namespace
  const rightNamespace = prefs.splitRightNamespace ?? namespace

  const sharedTabBarProps = {
    orderedKinds,
    pinnedKinds: prefs.pinned,
    favoriteKinds: prefs.favorites,
    tabOrder: prefs.tabOrder,
    onReorderPinned: handleReorderPinned,
    onReorderMergedTabs: handleReorderMergedTabs,
    onTogglePin: togglePin,
    onToggleFavorite: toggleFavorite,
    onClose: handleCloseTab,
    contextActions
  }

  const leftTarget = resolveSplitPane(prefs, 'left', openVirtualPages, orderedKinds)
  const rightTarget = resolveSplitPane(prefs, 'right', openVirtualPages, orderedKinds)
  const blockingVirtual =
    showingVirtual && selectedVirtualPage != null && !isSplittableVirtualPage(selectedVirtualPage)
  if (prefs.splitView && allowResourceSplit && leftTarget && rightTarget && !blockingVirtual) {
    const panes: Array<{ pane: SplitPaneSide; target: SplitPaneTarget }> = [
      { pane: 'left', target: leftTarget },
      { pane: 'right', target: rightTarget }
    ]
    return (
      <div className="resource-kind-tabs-root resource-kind-tabs-root--split">
        <div className="resource-kind-tabs-content">
          <Splitter style={{ height: '100%' }}>
            {panes.map(({ pane, target }) => (
              <Splitter.Panel
                key={pane}
                defaultSize="50%"
                min={RESOURCE_TAB_SPLIT_PANEL_MIN_PX}
                className={prefs.focusedSplitPane === pane ? 'ml-split-pane--focused' : 'ml-split-pane'}
              >
                <div className="ml-split-pane-inner" onMouseDown={() => focusPane(pane)}>
                  {/* Same label row as the cluster split, so each pane says which cluster,
                      namespace and side it is. */}
                  <div
                    className={`ml-split-cluster-pane-label${prefs.focusedSplitPane === pane ? ' is-focused' : ''}`}
                  >
                    <span
                      className={`ml-split-cluster-pane-label__dot ml-split-cluster-pane-label__dot--${cluster?.status ?? 'idle'}`}
                      aria-hidden
                    />
                    <span className="ml-split-cluster-pane-label__name">
                      {cluster?.customName || cluster?.contextName || clusterId}
                      {target.type === 'kind' ? (
                        <span className="ml-split-cluster-pane-label__ns">
                          {' · '}
                          {formatNamespaceSelectionLabel(
                            pane === 'left' ? leftNamespace : rightNamespace,
                            t('common.allNamespaces')
                          ) || t('common.selectNamespaces')}
                        </span>
                      ) : null}
                    </span>
                    <span className="ml-split-cluster-pane-label__side">
                      {pane === 'left' ? t('resourceNav.paneLeft') : t('resourceNav.paneRight')}
                    </span>
                  </div>
                  <ResourceKindTabBar
                    {...sharedTabBarProps}
                    className="ml-resource-tab-bar--pane"
                    activeKind={target.type === 'kind' ? target.kind : null}
                    openVirtualPages={splittablePages}
                    activeVirtualPage={target.type === 'virtual' ? target.page : null}
                    onSelectKind={(kind) => handlePaneTabSelect(kind, pane)}
                    onSelectVirtualPage={(page) => openTargetInPane({ type: 'virtual', page }, pane)}
                    onCloseVirtualPage={(page) => closeVirtualPage(clusterId, page)}
                    extra={splitToggleExtra}
                  />
                  <div className="ml-split-pane-body">
                    {target.type === 'virtual' ? (
                      renderVirtualPage?.(target.page)
                    ) : (
                      <ResourceTable
                        clusterId={clusterId}
                        namespace={pane === 'left' ? leftNamespace : rightNamespace}
                        kind={target.kind}
                        isActive={isClusterActive}
                        onNamespaceChange={(ns) => handlePaneNamespaceChange(pane, ns)}
                      />
                    )}
                  </div>
                </div>
              </Splitter.Panel>
            ))}
          </Splitter>
        </div>
      </div>
    )
  }

  function renderAppKeepAlive(): React.ReactNode {
    if (!renderVirtualPage || keptAppPages.length === 0) return null
    // Only mount the absolute host while an app page is actually front.
    // Leaving an inset:0 / z-index:0 host mounted over Nodes/Pods paints a black
    // layer in Electron even when visibility:hidden (webview / compositor quirk).
    if (!clusterAppHostMounted(selectedVirtualPage)) return null
    return (
      <div className="ml-cluster-app-host is-front">
        {keptAppPages.map((page) =>
          selectedVirtualPage === page ? (
            <div key={page} className="ml-cluster-app-keep is-active">
              {renderVirtualPage(page)}
            </div>
          ) : null
        )}
      </div>
    )
  }

  function renderResourceContent(): React.ReactNode {
    if (showingVirtual && isClusterAppPage(selectedVirtualPage)) {
      return renderAppKeepAlive()
    }
    if (showingVirtual && selectedVirtualPage && renderVirtualPage) {
      return renderVirtualPage(selectedVirtualPage)
    }
    if (activeKind) {
      return (
        <ResourceToolbarSlotContext.Provider value={toolbarSlot}>
          <ResourceTable
            clusterId={clusterId}
            namespace={namespace}
            kind={activeKind}
            isActive={isClusterActive}
          />
        </ResourceToolbarSlotContext.Provider>
      )
    }
    return (
      <div className="ml-cluster-view__center" style={{ padding: 24 }}>
        <EmptyState
          title="Nothing open"
          description="Opening Pods…"
        />
      </div>
    )
  }

  return (
    <div className="resource-kind-tabs-root">
      <ResourceKindTabBar
        {...sharedTabBarProps}
        activeKind={tabActiveKey ?? null}
        openVirtualPages={openVirtualPages}
        activeVirtualPage={showingVirtual ? selectedVirtualPage : null}
        onSelectKind={handleTabSelect}
        onSelectVirtualPage={(page) => openVirtualPage(clusterId, page)}
        onCloseVirtualPage={(page) => closeVirtualPage(clusterId, page)}
        extra={tabBarExtra}
        toolbarSlotRef={setToolbarSlot}
      />
      <div className="resource-kind-tabs-content">{renderResourceContent()}</div>
    </div>
  )
}
