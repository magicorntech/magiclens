import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Dropdown, Input, type MenuProps } from 'antd'
import { LayoutGroup, Reorder, useDragControls } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import {
  ChevronDown,
  Columns2,
  PanelLeft,
  PanelRight,
  Pin,
  Search,
  Star,
  X,
  XCircle
} from 'lucide-react'
import type { ResourceKind } from '@shared/resourceKinds'
import type { VirtualPageKey } from '@shared/types/navigation'
import { motion as motionTokens } from '../../design-system/tokens'
import { TabIndicator } from '../ui/motion/primitives'
import { virtualPageIcons } from '../../icons/resourceKindIcons'
import { VIRTUAL_PAGE_LABELS } from '../../resourceConfig/virtualPageLabels'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import {
  filterTabsByQuery,
  isSplittableVirtualPage,
  kindTabId,
  mergeTabOrder,
  virtualTabId
} from '../../utils/resourceTabPreferences'
import { Icon } from '../ui/Icon'
import { ResourceTabLabel } from './ResourceTabLabel'

export interface ResourceTabContextActions {
  onClose: (kind: ResourceKind) => void
  onCloseOthers: (kind: ResourceKind) => void
  onCloseAll: () => void
  onCloseToRight: (kind: ResourceKind) => void
  onCloseSplitTabs?: () => void
  onTogglePin: (kind: ResourceKind) => void
  onToggleFavorite: (kind: ResourceKind) => void
  onToggleSplit: () => void
  onOpenInLeftPane?: (kind: ResourceKind) => void
  onOpenInRightPane?: (kind: ResourceKind) => void
  onSplitWithVirtual?: (page: VirtualPageKey) => void
  onOpenVirtualInPane?: (page: VirtualPageKey, pane: 'left' | 'right') => void
  onCloseVirtual?: (page: VirtualPageKey) => void
  allowSplit: boolean
  /** Open kinds plus Helm, Grafana, Prometheus, and Argo pages. */
  splitCandidateCount: number
  splitActive: boolean
  canCloseAll: boolean
  canCloseSplitTabs: boolean
  pinnedKinds: ResourceKind[]
  favoriteKinds: ResourceKind[]
  orderedKinds: ResourceKind[]
}

interface ResourceKindTabBarProps {
  orderedKinds: ResourceKind[]
  pinnedKinds: ResourceKind[]
  activeKind: ResourceKind | null
  favoriteKinds: ResourceKind[]
  openVirtualPages?: VirtualPageKey[]
  activeVirtualPage?: VirtualPageKey | null
  onSelectKind: (kind: ResourceKind) => void
  onSelectVirtualPage?: (page: VirtualPageKey) => void
  onCloseVirtualPage?: (page: VirtualPageKey) => void
  /** Saved cross-type display order (`kind:X` / `virtual:X` ids). */
  tabOrder?: string[]
  onReorderMergedTabs: (ids: string[]) => void
  onReorderPinned: (kinds: ResourceKind[]) => void
  onTogglePin: (kind: ResourceKind) => void
  onToggleFavorite: (kind: ResourceKind) => void
  onClose: (kind: ResourceKind) => void
  contextActions: ResourceTabContextActions
  extra?: React.ReactNode
  /** Receives the element the page toolbar is drawn into, between the tabs and `extra`. */
  toolbarSlotRef?: (el: HTMLDivElement | null) => void
  className?: string
}

interface TabBarItemProps {
  /** Reorder value — the merged-order id, not the kind, so both tab types share one group. */
  id: string
  kind: ResourceKind
  active: boolean
  pinned: boolean
  favorite: boolean
  closable: boolean
  onSelect: () => void
  onTogglePin: (kind: ResourceKind) => void
  onToggleFavorite: (kind: ResourceKind) => void
  onClose: (kind: ResourceKind) => void
  contextMenuItems: MenuProps['items']
  onContextMenuClick: MenuProps['onClick']
}

function buildTabContextMenu(
  kind: ResourceKind,
  actions: ResourceTabContextActions
): MenuProps['items'] {
  const pinned = actions.pinnedKinds.includes(kind)
  const favorite = actions.favoriteKinds.includes(kind)
  const closable = !pinned
  const index = actions.orderedKinds.indexOf(kind)
  const hasOthersToClose = actions.orderedKinds.some((k) => k !== kind && !actions.pinnedKinds.includes(k))
  const hasToRight = actions.orderedKinds
    .slice(index + 1)
    .some((k) => !actions.pinnedKinds.includes(k))

  const items: NonNullable<MenuProps['items']> = [
    {
      key: 'close',
      label: 'Close tab',
      icon: <Icon icon={X} variant="detail" />,
      disabled: !closable
    },
    {
      key: 'close-others',
      label: 'Close other tabs',
      icon: <Icon icon={XCircle} variant="detail" />,
      disabled: !hasOthersToClose
    },
    {
      key: 'close-to-right',
      label: 'Close tabs to the right',
      icon: <Icon icon={XCircle} variant="detail" />,
      disabled: !hasToRight
    },
    {
      key: 'close-all',
      label: 'Close all tabs',
      icon: <Icon icon={XCircle} variant="detail" />,
      disabled: !actions.canCloseAll,
      danger: true
    }
  ]

  if (actions.splitActive && actions.canCloseSplitTabs) {
    items.push({
      key: 'close-split-tabs',
      label: 'Close both split tabs',
      icon: <Icon icon={XCircle} variant="detail" />
    })
  }

  items.push({ type: 'divider' })

  if (actions.allowSplit) {
    items.push({
      key: 'toggle-split',
      label: actions.splitActive ? 'Exit split view' : 'Split view',
      icon: <Icon icon={Columns2} variant="detail" />,
      disabled: !actions.splitActive && actions.splitCandidateCount < 2
    })

    if (actions.splitActive) {
      items.push(
        {
          key: 'open-left',
          label: 'Open in left pane',
          icon: <Icon icon={PanelLeft} variant="detail" />
        },
        {
          key: 'open-right',
          label: 'Open in right pane',
          icon: <Icon icon={PanelRight} variant="detail" />
        }
      )
    }

    items.push({ type: 'divider' })
  }

  items.push(
    {
      key: 'pin',
      label: pinned ? 'Unpin tab' : 'Pin tab',
      icon: <Icon icon={Pin} variant="detail" />
    },
    {
      key: 'favorite',
      label: favorite ? 'Remove favorite' : 'Add favorite',
      icon: <Icon icon={Star} variant="detail" fill={favorite ? 'currentColor' : 'none'} />
    }
  )

  return items
}

function buildBarContextMenu(actions: ResourceTabContextActions): MenuProps['items'] {
  const items: NonNullable<MenuProps['items']> = []

  if (actions.allowSplit) {
    items.push({
      key: 'toggle-split',
      label: actions.splitActive ? 'Exit split view' : 'Split view',
      icon: <Icon icon={Columns2} variant="detail" />,
      disabled: !actions.splitActive && actions.splitCandidateCount < 2
    })
  }

  if (actions.splitActive && actions.canCloseSplitTabs) {
    items.push({
      key: 'close-split-tabs',
      label: 'Close both split tabs',
      icon: <Icon icon={XCircle} variant="detail" />
    })
  }

  items.push({
    key: 'close-all',
    label: 'Close all tabs',
    icon: <Icon icon={XCircle} variant="detail" />,
    disabled: !actions.canCloseAll,
    danger: true
  })

  return items
}

function TabBarItem({
  id,
  kind,
  active,
  pinned,
  favorite,
  closable,
  onSelect,
  onTogglePin,
  onToggleFavorite,
  onClose,
  contextMenuItems,
  onContextMenuClick
}: TabBarItemProps): React.JSX.Element {
  const dragControls = useDragControls()
  const dragBounds = useContext(TabDragBoundsContext)
  const tabRow = useContext(TabRowContext)

  return (
    <Dropdown
      menu={{ items: contextMenuItems, onClick: onContextMenuClick }}
      trigger={['contextMenu']}
      destroyOnHidden
    >
      <Reorder.Item
        value={id}
        data-tab-id={id}
        dragListener={false}
        dragControls={dragControls}
        onDrag={(event) => scrollStripNearEdge(dragBounds, event)}
        dragConstraints={tabRow ?? undefined}
        dragElastic={0}
        layout="position"
        transition={{ layout: { duration: motionTokens.normal, ease: 'easeOut' } }}
        className={`ml-resource-tab-bar__item${active ? ' ml-resource-tab-bar__item--active' : ''}`}
        whileDrag={{
          scale: 1.02,
          zIndex: 20,
          boxShadow: 'var(--ml-shadow-md)',
          cursor: 'grabbing'
        }}
        onClick={onSelect}
        onPointerDown={(e) => startTabDrag(e, dragControls)}
        onAuxClick={(e) => {
          if (e.button === 1 && closable) {
            e.preventDefault()
            onClose(kind)
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSelect()
          }
        }}
        // This tab already has its own context menu (the Dropdown wrapping this item).
        // Without stopping propagation, a right-click here also reaches the tab BAR's own
        // Dropdown (wrapping the whole bar, for right-clicking empty space), so both menus'
        // items rendered at once — every entry they share, like "Split view" and "Close
        // all", visibly duplicated.
        onContextMenu={(e) => e.stopPropagation()}
        role="tab"
        aria-selected={active}
        tabIndex={active ? 0 : -1}
      >
        <ResourceTabLabel
          kind={kind}
          pinned={pinned}
          favorite={favorite}
          closable={closable}
          onTogglePin={onTogglePin}
          onToggleFavorite={onToggleFavorite}
          onClose={onClose}
        />
        {active ? <TabIndicator layoutId="ml-resource-tab" variant="topline" /> : null}
      </Reorder.Item>
    </Dropdown>
  )
}

function tabContextMenuHandler(
  kind: ResourceKind,
  contextActions: ResourceTabContextActions
): NonNullable<MenuProps['onClick']> {
  return ({ key }) => {
    switch (key) {
      case 'close':
        contextActions.onClose(kind)
        break
      case 'close-others':
        contextActions.onCloseOthers(kind)
        break
      case 'close-to-right':
        contextActions.onCloseToRight(kind)
        break
      case 'close-all':
        contextActions.onCloseAll()
        break
      case 'close-split-tabs':
        contextActions.onCloseSplitTabs?.()
        break
      case 'toggle-split':
        contextActions.onToggleSplit()
        break
      case 'open-left':
        contextActions.onOpenInLeftPane?.(kind)
        break
      case 'open-right':
        contextActions.onOpenInRightPane?.(kind)
        break
      case 'pin':
        contextActions.onTogglePin(kind)
        break
      case 'favorite':
        contextActions.onToggleFavorite(kind)
        break
      default:
        break
    }
  }
}

interface TabGroupProps {
  /** `kind:X` / `virtual:X` ids — see resourceTabPreferences. */
  ids: string[]
  activeKind: ResourceKind | null
  activeVirtualPage: VirtualPageKey | null
  pinnedKinds: ResourceKind[]
  favoriteKinds: ResourceKind[]
  onSelectKind: (kind: ResourceKind) => void
  onSelectVirtualPage?: (page: VirtualPageKey) => void
  onCloseVirtualPage?: (page: VirtualPageKey) => void
  onReorder: (ids: string[]) => void
  onTogglePin: (kind: ResourceKind) => void
  onToggleFavorite: (kind: ResourceKind) => void
  onClose: (kind: ResourceKind) => void
  contextActions: ResourceTabContextActions
}

/**
 * One Reorder.Group covering both resource-kind and virtual-page tabs, so an overview tab
 * can be dragged in among the resource tabs instead of being locked to its own leading group.
 */
function TabReorderGroup({
  ids,
  activeKind,
  activeVirtualPage,
  pinnedKinds,
  favoriteKinds,
  onSelectKind,
  onSelectVirtualPage,
  onCloseVirtualPage,
  onReorder,
  onTogglePin,
  onToggleFavorite,
  onClose,
  contextActions
}: TabGroupProps): React.JSX.Element {
  const layoutScope = useId()
  const rowRef = useRef<HTMLUListElement>(null)
  return (
    <LayoutGroup id={layoutScope}>
    <TabRowContext.Provider value={rowRef}>
    <Reorder.Group
      ref={rowRef}
      axis="x"
      values={ids}
      onReorder={(next) => onReorder(next as string[])}
      className="ml-resource-tab-bar__group"
      layoutScroll
    >
      {ids.map((id) => {
        if (id.startsWith('virtual:')) {
          const page = id.slice('virtual:'.length) as VirtualPageKey
          return (
            <VirtualTabItem
              key={id}
              id={id}
              page={page}
              active={activeVirtualPage === page}
              onSelect={() => onSelectVirtualPage?.(page)}
              onClose={() => onCloseVirtualPage?.(page)}
              contextActions={contextActions}
            />
          )
        }
        const kind = id.slice('kind:'.length) as ResourceKind
        return (
          <TabBarItem
            key={id}
            id={id}
            kind={kind}
            active={kind === activeKind}
            pinned={pinnedKinds.includes(kind)}
            favorite={favoriteKinds.includes(kind)}
            closable={!pinnedKinds.includes(kind)}
            onSelect={() => onSelectKind(kind)}
            onTogglePin={onTogglePin}
            onToggleFavorite={onToggleFavorite}
            onClose={onClose}
            contextMenuItems={buildTabContextMenu(kind, contextActions)}
            onContextMenuClick={tabContextMenuHandler(kind, contextActions)}
          />
        )
      })}
    </Reorder.Group>
    </TabRowContext.Provider>
    </LayoutGroup>
  )
}

/**
 * Roving-tabindex ARIA `tab` pattern needs arrow keys to move focus between tabs
 * (Enter/Space then activates the focused one) — queried live off the DOM rather than
 * tracked in state so it keeps working across drag-reordering and virtual/pinned/unpinned
 * group boundaries without separate plumbing for each.
 */
function handleTabListKeyDown(e: React.KeyboardEvent<HTMLDivElement>): void {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
  const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'))
  if (tabs.length < 2) return
  const currentIndex = tabs.indexOf(document.activeElement as HTMLElement)
  if (currentIndex === -1) return
  e.preventDefault()
  const delta = e.key === 'ArrowRight' ? 1 : -1
  const next = tabs[(currentIndex + delta + tabs.length) % tabs.length]
  next.focus()
}

function buildVirtualTabContextMenu(
  page: VirtualPageKey,
  actions: ResourceTabContextActions
): MenuProps['items'] {
  const items: NonNullable<MenuProps['items']> = []
  if (actions.allowSplit && isSplittableVirtualPage(page)) {
    items.push({
      key: 'toggle-split',
      label: actions.splitActive ? 'Exit split view' : 'Split view',
      icon: <Icon icon={Columns2} variant="detail" />,
      disabled: !actions.splitActive && actions.splitCandidateCount < 2
    })
    if (actions.splitActive) {
      items.push(
        {
          key: 'open-left',
          label: 'Open in left pane',
          icon: <Icon icon={PanelLeft} variant="detail" />
        },
        {
          key: 'open-right',
          label: 'Open in right pane',
          icon: <Icon icon={PanelRight} variant="detail" />
        }
      )
    }
    items.push({ type: 'divider' })
  }
  items.push({
    key: 'close',
    label: 'Close tab',
    icon: <Icon icon={X} variant="detail" />
  })
  return items
}

function virtualTabContextMenuHandler(
  page: VirtualPageKey,
  actions: ResourceTabContextActions,
  onClose: () => void
): NonNullable<MenuProps['onClick']> {
  return ({ key }) => {
    switch (key) {
      case 'close':
        actions.onCloseVirtual?.(page)
        onClose()
        break
      case 'toggle-split':
        if (actions.splitActive) actions.onToggleSplit()
        else actions.onSplitWithVirtual?.(page)
        break
      case 'open-left':
        actions.onOpenVirtualInPane?.(page, 'left')
        break
      case 'open-right':
        actions.onOpenVirtualInPane?.(page, 'right')
        break
      default:
        break
    }
  }
}

/** Browser-style: the whole tab is the drag handle (primary button only, not on its buttons).
 *  framer-motion waits for a few pixels of movement, so a plain click still selects. */
/** The tab strip's scroll box, so a dragged tab can scroll it. */
const TabDragBoundsContext = createContext<React.RefObject<HTMLDivElement | null> | null>(null)
/** The row of tabs itself: a dragged tab stays inside it, so it never widens the strip. */
const TabRowContext = createContext<React.RefObject<HTMLUListElement | null> | null>(null)

const EDGE_SCROLL_ZONE = 40
const EDGE_SCROLL_STEP = 14

/**
 * While a tab is dragged near either end of the strip, scroll the strip that way, so a tab can
 * reach positions out of view. (Drag constraints are not used: framer re-applies them on every
 * layout pass to all tabs, which piled scrolled-out tabs on top of each other at the edge.)
 */
function scrollStripNearEdge(
  strip: React.RefObject<HTMLDivElement | null> | null,
  event: MouseEvent | TouchEvent | PointerEvent
): void {
  const box = strip?.current
  if (!box || !('clientX' in event)) return
  const { left, right } = box.getBoundingClientRect()
  if (event.clientX > right - EDGE_SCROLL_ZONE) box.scrollLeft += EDGE_SCROLL_STEP
  else if (event.clientX < left + EDGE_SCROLL_ZONE) box.scrollLeft -= EDGE_SCROLL_STEP
}

function startTabDrag(e: React.PointerEvent, controls: ReturnType<typeof useDragControls>): void {
  if (e.button !== 0) return
  if ((e.target as HTMLElement).closest('.ml-resource-tab-action')) return
  controls.start(e)
}

function VirtualTabItem({
  id,
  page,
  active,
  onSelect,
  onClose,
  contextActions
}: {
  /** Reorder value — the merged-order id, not the page key. */
  id: string
  page: VirtualPageKey
  active: boolean
  onSelect: () => void
  onClose: () => void
  contextActions?: ResourceTabContextActions
}): React.JSX.Element {
  const { t } = useTranslation()
  const showIcons = useDisplaySettingsStore((s) => s.showResourceTabIcons)
  const dragControls = useDragControls()
  const dragBounds = useContext(TabDragBoundsContext)
  const tabRow = useContext(TabRowContext)
  const label = t(`resourceNav.virtual.${page}`, { defaultValue: VIRTUAL_PAGE_LABELS[page] })
  const menu =
    contextActions && isSplittableVirtualPage(page)
      ? {
          items: buildVirtualTabContextMenu(page, contextActions),
          onClick: virtualTabContextMenuHandler(page, contextActions, onClose)
        }
      : null
  const item = (
    <Reorder.Item
      value={id}
      data-tab-id={id}
      dragListener={false}
      dragControls={dragControls}
      onDrag={(event) => scrollStripNearEdge(dragBounds, event)}
      dragConstraints={tabRow ?? undefined}
      dragElastic={0}
      layout="position"
      transition={{ layout: { duration: motionTokens.normal, ease: 'easeOut' } }}
      role="tab"
      aria-selected={active}
      tabIndex={active ? 0 : -1}
      className={`ml-resource-tab-bar__item${active ? ' ml-resource-tab-bar__item--active' : ''}`}
      whileDrag={{
        scale: 1.02,
        zIndex: 20,
        boxShadow: 'var(--ml-shadow-md)',
        cursor: 'grabbing'
      }}
      onClick={onSelect}
      onPointerDown={(e) => startTabDrag(e, dragControls)}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault()
          onClose()
        }
      }}
      onContextMenu={menu ? (e) => e.stopPropagation() : undefined}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect()
        }
      }}
    >
      <span className="ml-resource-tab-label">
        {showIcons ? (
          <span className="ml-resource-tab-label-icon">
            <Icon icon={virtualPageIcons[page]} variant="micro" />
          </span>
        ) : null}
        <span className="ml-resource-tab-label-text" title={label}>
          {label}
        </span>
        <span className="ml-resource-tab-label-actions">
          <span
            className="ml-resource-tab-action ml-resource-tab-action--close"
            role="button"
            tabIndex={0}
            aria-label="Close tab"
            onClick={(e) => {
              e.stopPropagation()
              onClose()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                e.stopPropagation()
                onClose()
              }
            }}
          >
            <Icon icon={X} variant="micro" />
          </span>
        </span>
      </span>
      {active ? <TabIndicator layoutId="ml-resource-tab" variant="topline" /> : null}
    </Reorder.Item>
  )
  if (!menu) return item
  return (
    <Dropdown menu={menu} trigger={['contextMenu']} destroyOnHidden>
      {item}
    </Dropdown>
  )
}

interface TabOverflowMenuProps {
  /** The strip element itself (not a ref), so listeners move with it if it is ever replaced. */
  strip: HTMLDivElement | null
  /** Changes whenever the set or order of tabs does, so hidden tabs are measured again. */
  tabsKey: string
  activeId: string | null
  isClosable: (id: string) => boolean
  onPick: (id: string) => void
  onCloseTab: (id: string) => void
}

interface StripTab {
  id: string
  label: string
  /** Scrolled (partly) out of the strip. */
  hidden: boolean
}

/** A search field is worth its row once the list is longer than a glance. */
const OVERFLOW_SEARCH_MIN = 6

/**
 * Shown once tabs no longer fit: the count of hidden tabs opens a list of every open tab, with a
 * search field when there are many. Hidden is measured from the strip itself, so the menu follows
 * window size, toolbar width, scrolling and reordering without counting tab widths.
 */
function TabOverflowMenu({
  strip,
  tabsKey,
  activeId,
  isClosable,
  onPick,
  onCloseTab
}: TabOverflowMenuProps): React.JSX.Element | null {
  const { t } = useTranslation()
  const [tabs, setTabs] = useState<StripTab[]>([])
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const box = strip
    if (!box) return
    // Measured straight away: ResizeObserver already runs once per frame, and a strip has few tabs.
    const measure = (): void => {
      const bounds = box.getBoundingClientRect()
      // A strip that is not shown (another cluster's tab kept alive) has no geometry to measure.
      const next: StripTab[] =
        bounds.width === 0
          ? []
          : Array.from(box.querySelectorAll<HTMLElement>('[data-tab-id]')).map((tab) => {
              const r = tab.getBoundingClientRect()
              return {
                id: tab.dataset.tabId as string,
                label: (tab.querySelector('.ml-resource-tab-label') ?? tab).textContent?.trim() ?? '',
                hidden: r.left < bounds.left - 1 || r.right > bounds.right + 1
              }
            })
      setTabs((prev) =>
        prev.length === next.length &&
        prev.every((p, i) => p.id === next[i].id && p.label === next[i].label && p.hidden === next[i].hidden)
          ? prev
          : next
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    box.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer.disconnect()
      box.removeEventListener('scroll', measure)
    }
  }, [strip, tabsKey])

  const hiddenCount = tabs.filter((tab) => tab.hidden).length
  if (hiddenCount === 0) {
    // Closing tabs from inside the menu can make everything fit while it is open: forget that,
    // or the menu would pop up by itself the next time tabs overflow.
    if (open) setOpen(false)
    if (query) setQuery('')
    return null
  }
  const matches = filterTabsByQuery(tabs, query)
  const label = t('resourceNav.moreTabs', { count: hiddenCount })
  const pick = (id: string): void => {
    setOpen(false)
    onPick(id)
  }

  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setQuery('')
      }}
      rootClassName="ml-resource-tab-overflow-dropdown"
      menu={{
        selectable: true,
        selectedKeys: activeId ? [activeId] : [],
        items: matches.map((tab) => ({
          key: tab.id,
          label: (
            <span className={`ml-resource-tab-overflow__row${tab.hidden ? '' : ' is-visible'}`}>
              <span className="ml-resource-tab-overflow__name">{tab.label}</span>
              {isClosable(tab.id) ? (
                <button
                  type="button"
                  className="ml-icon-btn ml-resource-tab-overflow__close"
                  aria-label={t('resourceNav.closeTab')}
                  title={t('resourceNav.closeTab')}
                  onClick={(e) => {
                    e.stopPropagation()
                    onCloseTab(tab.id)
                  }}
                >
                  <Icon icon={X} variant="micro" />
                </button>
              ) : null}
            </span>
          )
        })),
        onClick: ({ key }) => pick(key)
      }}
      popupRender={(menuNode) => (
        <div className="ml-resource-tab-overflow">
          {tabs.length >= OVERFLOW_SEARCH_MIN ? (
            <div className="ml-resource-tab-overflow__search">
              <Input
                autoFocus
                allowClear
                size="small"
                prefix={<Icon icon={Search} variant="detail" />}
                placeholder={t('resourceNav.searchTabs')}
                aria-label={t('resourceNav.searchTabs')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  // Enter opens the first match; other keys stay in the field.
                  if (e.key === 'Enter' && matches[0]) pick(matches[0].id)
                  else if (e.key === 'Escape') setOpen(false)
                  e.stopPropagation()
                }}
              />
            </div>
          ) : null}
          {matches.length > 0 ? (
            menuNode
          ) : (
            <div className="ml-resource-tab-overflow__empty">{t('resourceNav.noTabMatch')}</div>
          )}
        </div>
      )}
    >
      <button type="button" className="ml-resource-tab-bar__overflow" aria-label={label} title={label}>
        <span className="ml-resource-tab-bar__overflow-count">{hiddenCount}</span>
        <Icon icon={ChevronDown} variant="micro" />
      </button>
    </Dropdown>
  )
}

export function ResourceKindTabBar({
  orderedKinds,
  pinnedKinds,
  activeKind,
  favoriteKinds,
  openVirtualPages = [],
  activeVirtualPage = null,
  onSelectKind,
  onSelectVirtualPage,
  onCloseVirtualPage,
  tabOrder = [],
  onReorderMergedTabs,
  onReorderPinned,
  onTogglePin,
  onToggleFavorite,
  onClose,
  contextActions,
  extra,
  toolbarSlotRef,
  className
}: ResourceKindTabBarProps): React.JSX.Element {
  const pinnedIds = useMemo(
    () => orderedKinds.filter((k) => pinnedKinds.includes(k)).map(kindTabId),
    [orderedKinds, pinnedKinds]
  )
  // Unpinned resource tabs and virtual-page tabs share one order so they can interleave.
  const mergedIds = useMemo(() => {
    const openIds = [
      ...openVirtualPages.map(virtualTabId),
      ...orderedKinds.filter((k) => !pinnedKinds.includes(k)).map(kindTabId)
    ]
    return mergeTabOrder(openIds, tabOrder)
  }, [openVirtualPages, orderedKinds, pinnedKinds, tabOrder])
  const kindActive = activeVirtualPage == null ? activeKind : null
  const scrollRef = useRef<HTMLDivElement>(null)
  const [stripEl, setStripEl] = useState<HTMLDivElement | null>(null)
  const setStrip = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el
    setStripEl(el)
  }, [])
  const tabsKey = [...pinnedIds, ...mergedIds].join('|')
  const activeId =
    activeVirtualPage != null ? virtualTabId(activeVirtualPage) : activeKind ? kindTabId(activeKind) : null

  // Bring the selected tab into view (chosen from the overflow menu, the sidebar or a shortcut).
  useEffect(() => {
    const box = scrollRef.current
    if (!box || !activeId) return
    const tab = box.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(activeId)}"]`)
    if (!tab) return
    const b = box.getBoundingClientRect()
    const r = tab.getBoundingClientRect()
    if (r.left < b.left) box.scrollBy({ left: r.left - b.left - 8, behavior: 'smooth' })
    else if (r.right > b.right) box.scrollBy({ left: r.right - b.right + 8, behavior: 'smooth' })
  }, [activeId, tabsKey])

  const pickTab = useCallback(
    (id: string) => {
      if (id.startsWith('virtual:')) onSelectVirtualPage?.(id.slice('virtual:'.length) as VirtualPageKey)
      else onSelectKind(id.slice('kind:'.length) as ResourceKind)
    },
    [onSelectKind, onSelectVirtualPage]
  )
  const closeTab = useCallback(
    (id: string) => {
      if (id.startsWith('virtual:')) onCloseVirtualPage?.(id.slice('virtual:'.length) as VirtualPageKey)
      else onClose(id.slice('kind:'.length) as ResourceKind)
    },
    [onClose, onCloseVirtualPage]
  )
  const isClosable = useCallback(
    (id: string) => !id.startsWith('kind:') || !pinnedKinds.includes(id.slice('kind:'.length) as ResourceKind),
    [pinnedKinds]
  )

  return (
    <Dropdown
      menu={{
        items: buildBarContextMenu(contextActions),
        onClick: ({ key }) => {
          if (key === 'toggle-split') contextActions.onToggleSplit()
          if (key === 'close-all') contextActions.onCloseAll()
          if (key === 'close-split-tabs') contextActions.onCloseSplitTabs?.()
        }
      }}
      trigger={['contextMenu']}
      destroyOnHidden
    >
      <div
        className={`ml-resource-tab-bar${toolbarSlotRef ? ' ml-resource-tab-bar--merged' : ''}${className ? ` ${className}` : ''}`}
      >
        <div className="ml-resource-tab-bar__inner">
          {/* Only the tabs are the tablist; the page toolbar drawn beside them is not part of it. */}
          <TabDragBoundsContext.Provider value={scrollRef}>
          <div
            ref={setStrip}
            className="ml-resource-tab-bar__scroll"
            role="tablist"
            onKeyDown={handleTabListKeyDown}
            // A mouse wheel scrolls the strip sideways; trackpads already send deltaX.
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
            }}
          >
            {pinnedIds.length > 0 ? (
              <>
                <TabReorderGroup
                  ids={pinnedIds}
                  activeKind={kindActive}
                  activeVirtualPage={activeVirtualPage}
                  pinnedKinds={pinnedKinds}
                  favoriteKinds={favoriteKinds}
                  onSelectKind={onSelectKind}
                  onReorder={(ids) =>
                    onReorderPinned(ids.map((id) => id.slice('kind:'.length) as ResourceKind))
                  }
                  onTogglePin={onTogglePin}
                  onToggleFavorite={onToggleFavorite}
                  onClose={onClose}
                  contextActions={contextActions}
                />
                {mergedIds.length > 0 ? <div className="ml-resource-tab-bar__sep" aria-hidden /> : null}
              </>
            ) : null}
            {mergedIds.length > 0 ? (
              <TabReorderGroup
                ids={mergedIds}
                activeKind={kindActive}
                activeVirtualPage={activeVirtualPage}
                pinnedKinds={pinnedKinds}
                favoriteKinds={favoriteKinds}
                onSelectKind={onSelectKind}
                onSelectVirtualPage={onSelectVirtualPage}
                onCloseVirtualPage={onCloseVirtualPage}
                onReorder={onReorderMergedTabs}
                onTogglePin={onTogglePin}
                onToggleFavorite={onToggleFavorite}
                onClose={onClose}
                contextActions={contextActions}
              />
            ) : null}
          </div>
          </TabDragBoundsContext.Provider>
          <TabOverflowMenu
            strip={stripEl}
            tabsKey={tabsKey}
            activeId={activeId}
            isClosable={isClosable}
            onPick={pickTab}
            onCloseTab={closeTab}
          />
          {toolbarSlotRef ? <div className="ml-resource-tab-bar__toolbar" ref={toolbarSlotRef} /> : null}
          {extra ? <div className="ml-resource-tab-bar__extra">{extra}</div> : null}
        </div>
      </div>
    </Dropdown>
  )
}
