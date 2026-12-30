import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Dropdown, Tooltip, message } from 'antd'
import type { MenuProps } from 'antd'
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  CopyX,
  ListX,
  PanelRightClose,
  LayoutList,
  PanelLeft,
  PanelRight,
  PlugZap,
  Plus,
  RefreshCw,
  RotateCcw,
  Unplug,
  X
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatShortcutBinding } from '@shared/types/keyboardShortcuts'
import { useClusterStore, type ClusterEntry } from '../../stores/clusterStore'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { canUseSplitLayouts, useLayoutMode } from '../../hooks/useLayoutMode'
import { connectCluster, disconnectCluster } from '../../clusterConnect'
import { Icon } from '../ui/Icon'
import { ChromeActions } from '../Layout/ChromeActions'
import { TabIndicator } from '../ui/motion/primitives'
import { ClusterAvatar } from './ClusterAvatar'
import { useClusterGroupsStore } from '../../stores/clusterGroupsStore'
import { workspaceAccentColor } from '@shared/types/clusterGroup'
import './browserTabs.css'

const DRAG_THRESHOLD_PX = 5
/** Pointer this close to the list edge while dragging scrolls the list. */
const EDGE_SCROLL_PX = 48
const IS_MAC = navigator.platform.includes('Mac')
const TAB_EASE = [0.23, 1, 0.32, 1] as const
/** Tabs shrink to this width before the strip starts to scroll (Chrome/Firefox behaviour). */
const TAB_MIN_PX = 120
/** Below this width a tab's name is usually cut; the search field gives its room up first. */
const TAB_COMFORT_PX = 144
/** The actions right of the tabs with the search field open. */
const ACTIONS_WITH_SEARCH_PX = 580
const TAB_GAP_PX = 2
/** The new-tab button and its margin, which sit after the last tab while everything fits. */
const NEW_TAB_PX = 34
/** The list's own side padding. */
const LIST_INSET_PX = 4

interface DragState {
  id: string
  startX: number
  /** Pointer offset inside the grabbed tab, so the tab doesn't jump to the cursor. */
  grabX: number
  active: boolean
}

/**
 * Browser-style cluster tabs: tabs share the strip and shrink to TAB_MIN_PX before it scrolls, arrows and the wheel scroll an
 * overflowing strip, a dragged tab follows the pointer while the others slide aside, and a
 * right-click menu carries split, connection and close actions.
 */
export function ClusterHeaderTabs(): React.JSX.Element {
  const { t } = useTranslation()
  const layoutScope = useId()
  const reduceMotion = useReducedMotion()
  const clusters = useClusterStore((s) => s.clusters)
  const openedTabs = useClusterStore((s) => s.openedTabs)
  const groups = useClusterGroupsStore((s) => s.groups)
  // A cluster's tile takes its workspace colour, as in the sidebar.
  const workspaceAccentFor = (clusterId: string): string | undefined =>
    workspaceAccentColor(groups.find((g) => g.clusterIds.includes(clusterId))?.accent) ?? undefined
  const activeView = useClusterStore((s) => s.activeView)
  const activeClusterId = useClusterStore((s) => s.activeClusterId)
  const splitView = useClusterStore((s) => s.splitView)
  const splitLeftClusterId = useClusterStore((s) => s.splitLeftClusterId)
  const splitRightClusterId = useClusterStore((s) => s.splitRightClusterId)
  const focusedSplitPane = useClusterStore((s) => s.focusedSplitPane)
  const recentlyClosedTabs = useClusterStore((s) => s.recentlyClosedTabs)
  const setActiveCluster = useClusterStore((s) => s.setActiveCluster)
  const closeClusterTab = useClusterStore((s) => s.closeClusterTab)
  const closeClusterTabs = useClusterStore((s) => s.closeClusterTabs)
  const reopenClosedTab = useClusterStore((s) => s.reopenClosedTab)
  const moveOpenedTab = useClusterStore((s) => s.moveOpenedTab)
  const openInSplitPane = useClusterStore((s) => s.openInSplitPane)
  const disableSplitView = useClusterStore((s) => s.disableSplitView)
  const openClusterTab = useClusterStore((s) => s.openClusterTab)
  const setActiveView = useClusterStore((s) => s.setActiveView)
  const setAddClusterModalOpen = useClusterStore((s) => s.setAddClusterModalOpen)
  const showClusterTabLogos = useDisplaySettingsStore((s) => s.showClusterTabLogos)
  /** Where the title bar's empty space was right-clicked; the strip menu opens there. */
  const [stripMenuAt, setStripMenuAt] = useState<{ x: number; y: number } | null>(null)

  // The main process blocks Windows' own window menu on the title bar and reports the point.
  useEffect(() => window.api.app.onTitlebarContextMenu?.((point) => setStripMenuAt(point)), [])
  const shortcuts = useDisplaySettingsStore((s) => s.keyboardShortcuts)
  const allowSplit = canUseSplitLayouts(useLayoutMode())

  const railRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const suppressClickRef = useRef(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [edges, setEdges] = useState({ overflow: false, atStart: true, atEnd: true })
  const [crowded, setCrowded] = useState(false)

  // Tabs only while working inside a cluster session — hide on Clusters / Sparks / Molly.
  const showTabs = activeView === 'tabs'
  const openClusters = useMemo(
    () =>
      showTabs
        ? openedTabs.map((id) => clusters.find((c) => c.id === id)).filter((c): c is ClusterEntry => !!c)
        : [],
    [showTabs, openedTabs, clusters]
  )
  const closedClusters = useMemo(() => {
    const open = new Set(openedTabs)
    const rank = (c: ClusterEntry): number => (c.status === 'connected' ? 0 : c.status === 'connecting' ? 1 : 2)
    return clusters
      .filter((c) => !open.has(c.id))
      .sort((a, b) => rank(a) - rank(b) || (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))
  }, [clusters, openedTabs])
  const canReopen = recentlyClosedTabs.some((id) => clusters.some((c) => c.id === id))

  /* —— Overflow: arrows + fades only when the tabs can't shrink any further ——
     Decided from the tab count and the rail's width, never from scrollWidth: a closing tab stays
     in the DOM while it animates out, and the arrows themselves take room, so measuring the
     list made the strip flip into scroll mode on close and stay there. */
  const tabCount = openClusters.length
  const measure = useCallback((): void => {
    const rail = railRef.current
    const el = listRef.current
    if (!rail || !el) return
    const style = getComputedStyle(rail)
    const railWidth = rail.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    const needed = tabCount * TAB_MIN_PX + Math.max(0, tabCount - 1) * TAB_GAP_PX + NEW_TAB_PX + LIST_INSET_PX * 2
    const overflow = needed > railWidth
    const next = {
      overflow,
      atStart: !overflow || el.scrollLeft <= 1,
      atEnd: !overflow || el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
    }
    setEdges((prev) =>
      prev.overflow === next.overflow && prev.atStart === next.atStart && prev.atEnd === next.atEnd ? prev : next
    )
    // Judged from the whole strip, whose width does not depend on the search field: judging from
    // the rail would flip back and forth as the field opens and closes.
    const strip = rail.parentElement
    if (strip) {
      setCrowded(strip.clientWidth - ACTIONS_WITH_SEARCH_PX < tabCount * TAB_COMFORT_PX + NEW_TAB_PX + LIST_INSET_PX * 2)
    }
  }, [tabCount])

  useLayoutEffect(() => {
    measure()
  }, [measure])

  useEffect(() => {
    const rail = railRef.current
    const list = listRef.current
    if (!rail || !list) return
    const ro = new ResizeObserver(measure)
    ro.observe(rail)
    ro.observe(list)
    return () => ro.disconnect()
  }, [measure, tabCount > 0])

  // Keep the active tab in view, as a browser does after Ctrl+Tab or opening a cluster.
  useEffect(() => {
    if (!activeClusterId || !listRef.current) return
    const el = listRef.current.querySelector<HTMLElement>(`[data-cluster-id="${activeClusterId}"]`)
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' })
  }, [activeClusterId, reduceMotion, edges.overflow, openClusters.length])

  function scrollByPage(direction: 1 | -1): void {
    const el = listRef.current
    if (!el) return
    el.scrollBy({ left: direction * el.clientWidth * 0.7, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  /* —— Drag to reorder: the grabbed tab follows the pointer; the rest animate into place —— */
  useEffect(() => {
    function slotOf(id: string): HTMLElement | null {
      return listRef.current?.querySelector<HTMLElement>(`[data-tab-slot="${id}"]`) ?? null
    }

    function follow(clientX: number): void {
      const drag = dragRef.current
      const list = listRef.current
      const slot = drag && slotOf(drag.id)
      if (!drag || !list || !slot) return
      const listLeft = list.getBoundingClientRect().left
      // offsetLeft ignores transforms, so it is the slot's settled place in the row.
      const slots = [...list.querySelectorAll<HTMLElement>('[data-tab-slot]')]
      const first = slots[0]
      const last = slots[slots.length - 1]
      // Keep the dragged tab inside the row: past either end it would widen the strip's
      // scroll area, flash the overflow arrows and clip the tab.
      const minX = first.offsetLeft - slot.offsetLeft
      const maxX = last.offsetLeft + last.offsetWidth - (slot.offsetLeft + slot.offsetWidth)
      const rawX = clientX - listLeft + list.scrollLeft - drag.grabX - slot.offsetLeft
      const x = Math.min(maxX, Math.max(minX, rawX))
      slot.style.transform = `translateX(${x}px)`

      // Insert where the dragged tab's centre falls among the other tabs' centres.
      const centre = slot.offsetLeft + x + slot.offsetWidth / 2
      const others = slots.filter((s) => s !== slot)
      const index = others.filter((s) => s.offsetLeft + s.offsetWidth / 2 < centre).length
      const order = useClusterStore.getState().openedTabs
      if (order.indexOf(drag.id) !== index) moveOpenedTab(drag.id, index)

      const rect = list.getBoundingClientRect()
      if (clientX < rect.left + EDGE_SCROLL_PX) list.scrollLeft -= 10
      else if (clientX > rect.right - EDGE_SCROLL_PX) list.scrollLeft += 10
    }

    function onPointerMove(e: PointerEvent): void {
      const drag = dragRef.current
      if (!drag) return
      if (!drag.active) {
        if (Math.abs(e.clientX - drag.startX) < DRAG_THRESHOLD_PX) return
        drag.active = true
        suppressClickRef.current = true
        setDraggingId(drag.id)
        document.body.classList.add('ml-browser-tab-dragging')
      }
      follow(e.clientX)
    }

    function onPointerUp(): void {
      const drag = dragRef.current
      if (!drag) return
      dragRef.current = null
      if (!drag.active) return
      const slot = slotOf(drag.id)
      if (slot) {
        // Glide back into the slot it was dropped on.
        slot.classList.add('is-settling')
        slot.style.transform = ''
        window.setTimeout(() => slot.classList.remove('is-settling'), 200)
      }
      setDraggingId(null)
      document.body.classList.remove('ml-browser-tab-dragging')
      // The click that follows this pointerup (if any) fires first; after it, clicks count again.
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 0)
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      document.body.classList.remove('ml-browser-tab-dragging')
    }
  }, [moveOpenedTab])

  function onTabPointerDown(e: React.PointerEvent<HTMLElement>, id: string): void {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('.ml-browser-tab__close')) return
    const slot = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-tab-slot]')
    const rect = slot?.getBoundingClientRect()
    suppressClickRef.current = false
    dragRef.current = { id, startX: e.clientX, grabX: rect ? e.clientX - rect.left : 0, active: false }
  }

  function onTabClick(id: string): void {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    setActiveCluster(id)
  }

  function closeTab(e: React.MouseEvent, id: string): void {
    e.stopPropagation()
    e.preventDefault()
    closeClusterTab(id)
  }

  /* —— Menus —— */
  const sc = (id: keyof typeof shortcuts): string => formatShortcutBinding(shortcuts[id], IS_MAC)

  function tabMenu(cluster: ClusterEntry, index: number): MenuProps {
    const ids = openClusters.map((c) => c.id)
    const connected = cluster.status === 'connected'
    const items: MenuProps['items'] = [
      ...(allowSplit && ids.length >= 2
        ? [
            { key: 'split-left', icon: <Icon icon={PanelLeft} variant="detail" />, label: t('clusterTabs.openLeft') },
            { key: 'split-right', icon: <Icon icon={PanelRight} variant="detail" />, label: t('clusterTabs.openRight') },
            ...(splitView
              ? [
                  {
                    key: 'split-exit',
                    icon: <Icon icon={Columns2} variant="detail" />,
                    label: t('clusterActions.exitSplit'),
                    extra: sc('toggleSplitView')
                  }
                ]
              : []),
            { type: 'divider' as const }
          ]
        : []),
      connected
        ? { key: 'reconnect', icon: <Icon icon={RefreshCw} variant="detail" />, label: t('clusterTabs.reconnect') }
        : { key: 'connect', icon: <Icon icon={PlugZap} variant="detail" />, label: t('clusterTabs.connect') },
      ...(connected
        ? [{ key: 'disconnect', icon: <Icon icon={Unplug} variant="detail" />, label: t('clusterTabs.disconnect') }]
        : []),
      { key: 'copy', icon: <Icon icon={Copy} variant="detail" />, label: t('clusterTabs.copyContext') },
      { type: 'divider' },
      {
        key: 'move-start',
        icon: <Icon icon={ArrowLeftToLine} variant="detail" />,
        label: t('clusterTabs.moveStart'),
        disabled: index === 0
      },
      {
        key: 'move-end',
        icon: <Icon icon={ArrowRightToLine} variant="detail" />,
        label: t('clusterTabs.moveEnd'),
        disabled: index === ids.length - 1
      },
      { type: 'divider' },
      { key: 'close', icon: <Icon icon={X} variant="detail" />, label: t('clusterTabs.close') },
      { key: 'close-others', icon: <Icon icon={CopyX} variant="detail" />, label: t('clusterTabs.closeOthers'), disabled: ids.length < 2 },
      { key: 'close-right', icon: <Icon icon={PanelRightClose} variant="detail" />, label: t('clusterTabs.closeRight'), disabled: index === ids.length - 1 },
      { key: 'close-all', icon: <Icon icon={ListX} variant="detail" />, label: t('clusterTabs.closeAll') },
      ...(canReopen
        ? [
            { type: 'divider' as const },
            {
              key: 'reopen',
              icon: <Icon icon={RotateCcw} variant="detail" />,
              label: t('clusterTabs.reopen'),
              extra: sc('reopenClusterTab')
            }
          ]
        : [])
    ]

    const onClick: MenuProps['onClick'] = ({ key }) => {
      switch (key) {
        case 'split-left':
          return openInSplitPane(cluster.id, 'left')
        case 'split-right':
          return openInSplitPane(cluster.id, 'right')
        case 'split-exit':
          return disableSplitView()
        case 'connect':
          return void connectCluster(cluster.id, cluster.source, cluster.contextName)
        case 'reconnect':
          return void disconnectCluster(cluster.id).then(() =>
            connectCluster(cluster.id, cluster.source, cluster.contextName)
          )
        case 'disconnect':
          return void disconnectCluster(cluster.id)
        case 'copy':
          return void navigator.clipboard
            .writeText(cluster.contextName)
            .then(() => message.success(t('clusterTabs.copied')))
        case 'move-start':
          return moveOpenedTab(cluster.id, 0)
        case 'move-end':
          return moveOpenedTab(cluster.id, ids.length - 1)
        case 'close':
          return closeClusterTab(cluster.id)
        case 'close-others':
          return closeClusterTabs(ids.filter((id) => id !== cluster.id))
        case 'close-right':
          return closeClusterTabs(ids.slice(index + 1))
        case 'close-all':
          return closeClusterTabs(ids)
        case 'reopen':
          return reopenClosedTab()
      }
    }

    return { items, onClick }
  }

  const statusDot = (c: ClusterEntry): React.JSX.Element => (
    <span className={`ml-browser-tab__status ml-browser-tab__status--${c.status}`} aria-hidden />
  )

  const newTabMenu: MenuProps = {
    className: 'ml-browser-tabs__menu',
    items: [
      ...(closedClusters.length
        ? [
            {
              key: 'group',
              type: 'group' as const,
              label: t('clusterTabs.openCluster'),
              children: closedClusters.slice(0, 12).map((c) => ({
                key: `open:${c.id}`,
                icon: statusDot(c),
                label: c.customName
              }))
            },
            { type: 'divider' as const }
          ]
        : []),
      ...(canReopen
        ? [
            {
              key: 'reopen',
              icon: <Icon icon={RotateCcw} variant="detail" />,
              label: t('clusterTabs.reopen'),
              extra: sc('reopenClusterTab')
            }
          ]
        : []),
      {
        key: 'all',
        icon: <Icon icon={LayoutList} variant="detail" />,
        label: t('clusterTabs.allClusters'),
        extra: sc('goToClusters')
      },
      { key: 'add', icon: <Icon icon={Plus} variant="detail" />, label: t('clusterTabs.addCluster') }
    ],
    onClick: ({ key }) => {
      if (key.startsWith('open:')) openClusterTab(key.slice(5))
      else if (key === 'reopen') reopenClosedTab()
      else if (key === 'all') setActiveView('clusters')
      else if (key === 'add') setAddClusterModalOpen(true)
    }
  }

  const allTabsMenu: MenuProps = {
    className: 'ml-browser-tabs__menu',
    selectable: true,
    selectedKeys: activeClusterId ? [activeClusterId] : [],
    items: openClusters.map((c) => ({ key: c.id, icon: statusDot(c), label: c.customName })),
    onClick: ({ key }) => setActiveCluster(key)
  }

  // Same entries as the new-tab button, opened where the empty title bar was right-clicked.
  // The anchor lives in <body>: the title bar has transformed ancestors, which would make
  // position: fixed relative to them instead of the window.
  const stripMenu = createPortal(
    <Dropdown
      open={stripMenuAt != null}
      onOpenChange={(next) => {
        if (!next) setStripMenuAt(null)
      }}
      trigger={['contextMenu']}
      placement="bottomLeft"
      destroyOnHidden
      menu={{
        ...newTabMenu,
        onClick: (info) => {
          setStripMenuAt(null)
          newTabMenu.onClick?.(info)
        }
      }}
    >
      <span
        className="ml-browser-tabs__menu-anchor"
        aria-hidden
        style={stripMenuAt ? { left: stripMenuAt.x, top: stripMenuAt.y } : undefined}
      />
    </Dropdown>,
    document.body
  )

  const newTabButton = (
    <Dropdown menu={newTabMenu} trigger={['click']} placement="bottomLeft">
      <Tooltip title={t('clusterTabs.newTab')} placement="bottom" mouseEnterDelay={0.4}>
        <button type="button" className="ml-browser-tabs__btn ml-browser-tabs__new titlebar-no-drag" aria-label={t('clusterTabs.newTab')}>
          <Icon icon={Plus} variant="action" />
        </button>
      </Tooltip>
    </Dropdown>
  )

  if (openClusters.length === 0) {
    return (
      <div className="ml-browser-tabs">
        <div className="ml-browser-tabs__list" aria-hidden />
        <div className="ml-browser-tabs__actions titlebar-no-drag">
          <ChromeActions showSplit={false} strip />
        </div>
        {stripMenu}
      </div>
    )
  }

  const tabTransition = reduceMotion ? { duration: 0 } : { duration: 0.2, ease: TAB_EASE }

  return (
    <div className={`ml-browser-tabs${crowded ? ' is-crowded' : ''}`}>
      <div
        ref={railRef}
        className={`ml-browser-tabs__rail${edges.overflow ? ' is-overflowing' : ''}`}
        style={{ '--ml-tab-min': `${TAB_MIN_PX}px` } as React.CSSProperties}
      >
        {edges.overflow ? (
          <button
            type="button"
            className="ml-browser-tabs__btn ml-browser-tabs__scroll titlebar-no-drag"
            onClick={() => scrollByPage(-1)}
            disabled={edges.atStart}
            aria-label={t('clusterTabs.scrollLeft')}
          >
            <Icon icon={ChevronLeft} variant="action" />
          </button>
        ) : null}

        <LayoutGroup id={layoutScope}>
          <div
            ref={listRef}
            className={`ml-browser-tabs__list${edges.overflow && !edges.atStart ? ' fade-start' : ''}${
              edges.overflow && !edges.atEnd ? ' fade-end' : ''
            }`}
            role="tablist"
            aria-label={t('clusterTabs.ariaList')}
            onScroll={measure}
            onWheel={(e) => {
              // A plain mouse wheel scrolls the strip sideways, like a browser's tab bar.
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
            }}
          >
            <AnimatePresence initial={false} mode="popLayout" onExitComplete={measure}>
              {openClusters.map((cluster, index) => {
                const inLeft = splitView && cluster.id === splitLeftClusterId
                const inRight = splitView && cluster.id === splitRightClusterId
                const active = splitView
                  ? (focusedSplitPane === 'left' && inLeft) || (focusedSplitPane === 'right' && inRight)
                  : cluster.id === activeClusterId
                const dragging = draggingId === cluster.id
                return (
                  <motion.div
                    key={cluster.id}
                    data-tab-slot={cluster.id}
                    className={`ml-browser-tab-slot${dragging ? ' is-dragging' : ''}`}
                    layout={dragging || reduceMotion ? false : 'position'}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.14 } }}
                    transition={tabTransition}
                  >
                    <Dropdown menu={tabMenu(cluster, index)} trigger={['contextMenu']}>
                      <Tooltip
                        title={
                          <span className="ml-browser-tab__tip">
                            <strong>{cluster.customName}</strong>
                            <span>{cluster.contextName}</span>
                          </span>
                        }
                        mouseEnterDelay={0.6}
                        placement="bottom"
                        open={draggingId ? false : undefined}
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={active}
                          aria-label={cluster.customName}
                          data-cluster-id={cluster.id}
                          className={`ml-browser-tab titlebar-no-drag${active ? ' is-active' : ''}${
                            inLeft || inRight ? ' is-in-split' : ''
                          }`}
                          onClick={() => onTabClick(cluster.id)}
                          onAuxClick={(e) => {
                            if (e.button === 1) closeTab(e, cluster.id)
                          }}
                          onPointerDown={(e) => onTabPointerDown(e, cluster.id)}
                        >
                          {statusDot(cluster)}
                          {showClusterTabLogos ? (
                            <span className="ml-browser-tab__logo">
                              <ClusterAvatar
                                logoUrl={cluster.logoUrl}
                                accentColor={workspaceAccentFor(cluster.id)}
                                name={cluster.customName}
                                contextName={cluster.contextName}
                                endpoint={cluster.endpoint}
                                size={18}
                              />
                            </span>
                          ) : null}
                          <span className="ml-browser-tab__label">{cluster.customName}</span>
                          {inLeft || inRight ? (
                            <span
                              className="ml-browser-tab__pane"
                              title={inLeft ? t('clusterTabs.paneLeft') : t('clusterTabs.paneRight')}
                            >
                              {inLeft ? 'L' : 'R'}
                            </span>
                          ) : null}
                          <span
                            className="ml-browser-tab__close"
                            role="button"
                            aria-label={t('clusterTabs.closeNamed', { name: cluster.customName })}
                            onClick={(e) => closeTab(e, cluster.id)}
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            <Icon icon={X} variant="micro" />
                          </span>
                          {active ? <TabIndicator variant="fill" /> : null}
                        </button>
                      </Tooltip>
                    </Dropdown>
                  </motion.div>
                )
              })}
            </AnimatePresence>
            {!edges.overflow ? newTabButton : null}
          </div>
        </LayoutGroup>

        {edges.overflow ? (
          <>
            <button
              type="button"
              className="ml-browser-tabs__btn ml-browser-tabs__scroll titlebar-no-drag"
              onClick={() => scrollByPage(1)}
              disabled={edges.atEnd}
              aria-label={t('clusterTabs.scrollRight')}
            >
              <Icon icon={ChevronRight} variant="action" />
            </button>
            {newTabButton}
            <Dropdown menu={allTabsMenu} trigger={['click']} placement="bottomRight">
              <Tooltip title={t('clusterTabs.allTabs', { count: openClusters.length })} placement="bottom" mouseEnterDelay={0.4}>
                <button
                  type="button"
                  className="ml-browser-tabs__btn ml-browser-tabs__all titlebar-no-drag"
                  aria-label={t('clusterTabs.allTabs', { count: openClusters.length })}
                >
                  <span className="ml-browser-tabs__all-count">{openClusters.length}</span>
                  <Icon icon={ChevronDown} variant="micro" />
                </button>
              </Tooltip>
            </Dropdown>
          </>
        ) : null}
      </div>

      <div className="ml-browser-tabs__actions titlebar-no-drag">
        <ChromeActions showSplit={openClusters.length >= 1} strip />
      </div>
      {stripMenu}
    </div>
  )
}
