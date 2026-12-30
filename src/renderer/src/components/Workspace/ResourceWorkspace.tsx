import type { LucideIcon } from 'lucide-react'
import {
  createContext,
  memo,
  startTransition,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { Dropdown, Spin, Tooltip, message, type MenuProps } from 'antd'
import {
  DockviewReact,
  type DockviewApi,
  type DockviewReadyEvent,
  type DockviewTheme,
  type IDockviewHeaderActionsProps,
  type IDockviewPanel,
  type IDockviewPanelHeaderProps,
  type IDockviewPanelProps
} from 'dockview-react'
import 'dockview-react/dist/styles/dockview.css'
import { useTranslation } from 'react-i18next'
import {
  Columns2,
  CopyX,
  ListX,
  Maximize2,
  Minimize2,
  PanelRightClose,
  Pin,
  PinOff,
  RotateCcw,
  Rows2,
  X
} from 'lucide-react'
import { isNamespaceScoped, type ResourceKind } from '@shared/resourceKinds'
import type { VirtualPageKey } from '@shared/types/navigation'
import { isClusterVisible } from '../../stores/clusterSplit'
import { useClusterStore } from '../../stores/clusterStore'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { useResourceList } from '../../queries/useResourceList'
import { kindIconLucide, virtualPageIcons } from '../../icons/resourceKindIcons'
import { VIRTUAL_PAGE_LABELS } from '../../resourceConfig/virtualPageLabels'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { Icon } from '../ui/Icon'
import { useEnterAnimation } from '../ui/motion/enterAnimation'
import { ResourceTable } from '../ResourceTable/ResourceTable'
import { ResourceDetailPanel } from '../ResourceTable/ResourceDetailPanel'
import { ResourceToolbarSlotContext } from '../ResourceTable/resourceToolbarSlot'
import { EmptyState } from '../ResourceTable/EmptyErrorStates'
import {
  panelIdFor,
  parsePanelId,
  reconcilePanels,
  storeActivePanelId,
  storePanelIds,
  type WorkspaceTarget
} from '../../workspace/resourceWorkspaceModel'
import { OpenResourceInTabContext, type OpenResourceInTab } from '../../workspace/workspaceContext'
import './resourceWorkspace.css'

const SAVE_DELAY_MS = 400
/*
 * Drag and drop: tabs slide apart to show where a dragged tab lands (Chrome-like), a thin line
 * marks the spot between tabs, and drop overlays are drawn inside their group so the header and
 * the panel area can be styled apart (resourceWorkspace.css).
 */
const THEME: DockviewTheme = {
  name: 'magiclens',
  className: 'ml-dockview-theme',
  tabAnimation: 'smooth',
  dndTabIndicator: 'line',
  dndOverlayMounting: 'relative',
  dndPanelOverlay: 'content'
}

interface WorkspaceCtx {
  clusterId: string
  namespace: string
  isClusterActive: boolean
  /** More than one group on screen: each list keeps its own namespace. */
  split: boolean
  pinnedKinds: ResourceKind[]
  toolbarSlots: Record<string, HTMLElement | null>
  setToolbarSlot: (groupId: string, el: HTMLElement | null) => void
  renderVirtualPage?: (page: VirtualPageKey) => React.ReactNode
  closePanel: (id: string) => void
  closePanels: (ids: string[]) => void
  togglePin: (kind: ResourceKind) => void
  reopenClosed: () => void
  splitPanel: (panel: IDockviewPanel, direction: 'right' | 'below') => void
}

const Ctx = createContext<WorkspaceCtx | null>(null)

function useWorkspaceCtx(): WorkspaceCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('ResourceWorkspace context missing')
  return ctx
}

/** The group a panel is in, kept current when the panel is dragged to another group. */
function usePanelGroupId(api: IDockviewPanelProps['api']): string {
  const [groupId, setGroupId] = useState(api.group.id)
  useEffect(() => {
    setGroupId(api.group.id)
    const sub = api.onDidGroupChange(() => setGroupId(api.group.id))
    return () => sub.dispose()
  }, [api])
  return groupId
}

/**
 * Whether the tab is the one showing in its group. Hidden tabs stay mounted (so a list keeps its
 * filters, sort and scroll position) but go idle: no live watch, no toolbar in the header.
 */
function usePanelVisible(api: IDockviewPanelProps['api']): boolean {
  const [visible, setVisible] = useState(api.isVisible)
  useEffect(() => {
    setVisible(api.isVisible)
    const sub = api.onDidVisibilityChange((event) => setVisible(event.isVisible))
    return () => sub.dispose()
  }, [api])
  return visible
}

/* —— Panels —— */

/** A panel's content box; it fades in each time its tab is brought to the front. */
function PanelFrame({
  visible,
  center = false,
  children
}: {
  visible: boolean
  center?: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  useEnterAnimation(ref, visible, visible)
  return (
    <div ref={ref} className={`ml-workspace-panel${center ? ' ml-workspace-panel--center' : ''}`}>
      {children}
    </div>
  )
}

/**
 * A list is costly to build, and its panel renders again for things the list does not read (the
 * toolbar slot arriving right after the first paint, a group being added): it follows its own props.
 */
const PanelResourceTable = memo(ResourceTable)

function KindPanel(props: IDockviewPanelProps<{ namespace?: string }>): React.JSX.Element | null {
  const ctx = useWorkspaceCtx()
  const groupId = usePanelGroupId(props.api)
  const visible = usePanelVisible(props.api)
  const panelApi = props.api
  const setPanelNamespace = useCallback((ns: string) => panelApi.updateParameters({ namespace: ns }), [panelApi])
  const target = parsePanelId(props.api.id)
  if (target?.type !== 'kind') return null
  const namespace = ctx.split ? (props.params?.namespace ?? ctx.namespace) : ctx.namespace
  return (
    // A hidden list has no slot: its toolbar is then drawn inside the (invisible) panel.
    <ResourceToolbarSlotContext.Provider value={visible ? (ctx.toolbarSlots[groupId] ?? null) : null}>
      <PanelFrame visible={visible}>
        <PanelResourceTable
          clusterId={ctx.clusterId}
          namespace={namespace}
          kind={target.kind}
          isActive={ctx.isClusterActive && visible}
          onNamespaceChange={ctx.split ? setPanelNamespace : undefined}
        />
      </PanelFrame>
    </ResourceToolbarSlotContext.Provider>
  )
}

function PagePanel(props: IDockviewPanelProps): React.JSX.Element | null {
  const ctx = useWorkspaceCtx()
  const visible = usePanelVisible(props.api)
  const target = parsePanelId(props.api.id)
  // Built-in pages (topology, app webviews…) only run while they are showing, as before.
  if (target?.type !== 'page' || !visible) return null
  return <PanelFrame visible={visible}>{ctx.renderVirtualPage?.(target.page)}</PanelFrame>
}

function ResourcePanel(props: IDockviewPanelProps): React.JSX.Element | null {
  const ctx = useWorkspaceCtx()
  const { t } = useTranslation()
  const visible = usePanelVisible(props.api)
  const target = parsePanelId(props.api.id)
  const kind = target?.type === 'res' ? target.kind : null
  const scoped = !!kind && isNamespaceScoped(kind)
  const namespaceSelection = target?.type === 'res' && scoped ? target.namespace : 'ALL'
  // The tab follows the live list (watch + fallback polling), so the detail stays current.
  const { data, isLoading } = useResourceList(ctx.clusterId, namespaceSelection, kind, ctx.isClusterActive && visible)
  if (target?.type !== 'res') return null
  const items = data && 'items' in data ? data.items : []
  const item = items.find((i) => i.name === target.name && (!scoped || i.namespace === target.namespace))
  if (!item) {
    return (
      <PanelFrame visible={visible} center>
        {isLoading || !data ? (
          <Spin />
        ) : (
          <EmptyState
            title={t('workspace.resourceGone')}
            description={t('workspace.resourceGoneHint', { kind: target.kind, name: target.name })}
          />
        )}
      </PanelFrame>
    )
  }
  return (
    <PanelFrame visible={visible}>
      <ResourceDetailPanel
        clusterId={ctx.clusterId}
        kind={target.kind}
        item={item}
        isActive={ctx.isClusterActive && visible}
        layout="tab"
        listQueryKey={['resource-list', ctx.clusterId, scoped ? namespaceSelection : 'ALL', target.kind]}
        onClose={() => ctx.closePanel(props.api.id)}
      />
    </PanelFrame>
  )
}

const PANEL_COMPONENTS = { kind: KindPanel, page: PagePanel, res: ResourcePanel } as Record<
  string,
  React.FunctionComponent<IDockviewPanelProps>
>

/* —— Tab —— */

function tabLabel(target: WorkspaceTarget, t: (key: string, opts?: Record<string, unknown>) => string): string {
  if (target.type === 'kind') return target.kind
  if (target.type === 'page') return t(`resourceNav.virtual.${target.page}`, { defaultValue: VIRTUAL_PAGE_LABELS[target.page] })
  return target.name
}

function WorkspaceTab(props: IDockviewPanelHeaderProps): React.JSX.Element | null {
  const ctx = useWorkspaceCtx()
  const { t } = useTranslation()
  const showIcons = useDisplaySettingsStore((s) => s.showResourceTabIcons)
  const target = parsePanelId(props.api.id)
  if (!target) return null
  const pinned = target.type === 'kind' && ctx.pinnedKinds.includes(target.kind)
  // Typed as possibly missing: a restored layout can carry ids this build does not map.
  const icon = (target.type === 'page' ? virtualPageIcons[target.page] : kindIconLucide[target.kind]) as
    | LucideIcon
    | undefined
  const label = tabLabel(target, t)
  const group = props.api.group
  const groupIds = group.panels.map((p) => p.id)
  const index = groupIds.indexOf(props.api.id)

  const items: MenuProps['items'] = [
    {
      key: 'split-right',
      icon: <Icon icon={Columns2} variant="detail" />,
      label: t('workspace.splitRight'),
      extra: 'Alt+\\',
      disabled: group.panels.length < 2
    },
    {
      key: 'split-down',
      icon: <Icon icon={Rows2} variant="detail" />,
      label: t('workspace.splitDown'),
      extra: 'Alt+-',
      disabled: group.panels.length < 2
    },
    ...(target.type === 'kind'
      ? [
          { type: 'divider' as const },
          {
            key: 'pin',
            icon: <Icon icon={pinned ? PinOff : Pin} variant="detail" />,
            label: pinned ? t('workspace.unpin') : t('workspace.pin')
          }
        ]
      : []),
    { type: 'divider' },
    { key: 'close', icon: <Icon icon={X} variant="detail" />, label: t('workspace.close'), extra: 'Alt+W', disabled: pinned },
    {
      key: 'close-others',
      icon: <Icon icon={CopyX} variant="detail" />,
      label: t('workspace.closeOthers'),
      disabled: groupIds.length < 2
    },
    {
      key: 'close-right',
      icon: <Icon icon={PanelRightClose} variant="detail" />,
      label: t('workspace.closeRight'),
      disabled: index === groupIds.length - 1
    },
    { key: 'close-all', icon: <Icon icon={ListX} variant="detail" />, label: t('workspace.closeAll') },
    { type: 'divider' },
    { key: 'reopen', icon: <Icon icon={RotateCcw} variant="detail" />, label: t('workspace.reopen'), extra: 'Alt+Shift+T' }
  ]

  const onClick: MenuProps['onClick'] = ({ key }) => {
    const panel = props.containerApi.getPanel(props.api.id)
    switch (key) {
      case 'split-right':
        return panel && ctx.splitPanel(panel, 'right')
      case 'split-down':
        return panel && ctx.splitPanel(panel, 'below')
      case 'pin':
        if (target.type === 'kind') ctx.togglePin(target.kind)
        return
      case 'close':
        return ctx.closePanel(props.api.id)
      case 'close-others':
        return ctx.closePanels(groupIds.filter((id) => id !== props.api.id))
      case 'close-right':
        return ctx.closePanels(groupIds.slice(index + 1))
      case 'close-all':
        return ctx.closePanels(groupIds)
      case 'reopen':
        return ctx.reopenClosed()
    }
  }

  return (
    <Dropdown menu={{ items, onClick }} trigger={['contextMenu']}>
      <div
        className={`ml-workspace-tab${pinned ? ' is-pinned' : ''}`}
        title={target.type === 'res' ? `${target.kind} · ${target.namespace ? `${target.namespace}/` : ''}${target.name}` : label}
        onAuxClick={(e) => {
          if (e.button === 1) {
            e.preventDefault()
            ctx.closePanel(props.api.id)
          }
        }}
      >
        {/* A saved layout can name a page this build has no icon for: skip the icon, don't crash. */}
        {icon && (showIcons || target.type === 'res') ? (
          <span className="ml-workspace-tab__icon" aria-hidden>
            <Icon icon={icon} variant="micro" />
          </span>
        ) : null}
        <span className="ml-workspace-tab__label">{label}</span>
        {target.type === 'res' && target.namespace ? (
          <span className="ml-workspace-tab__ns">{target.namespace}</span>
        ) : null}
        {pinned ? (
          <span className="ml-workspace-tab__pin" aria-label={t('workspace.pinned')}>
            <Icon icon={Pin} variant="micro" />
          </span>
        ) : (
          <button
            type="button"
            className="ml-workspace-tab__close"
            aria-label={t('workspace.closeNamed', { name: label })}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              ctx.closePanel(props.api.id)
            }}
          >
            <Icon icon={X} variant="micro" />
          </button>
        )}
      </div>
    </Dropdown>
  )
}

/* —— Group header: the active list's toolbar, split and maximize —— */

function GroupActions(props: IDockviewHeaderActionsProps): React.JSX.Element {
  const ctx = useWorkspaceCtx()
  const { t } = useTranslation()
  const [maximized, setMaximized] = useState(() => props.api.isMaximized())
  useEffect(() => {
    const sub = props.containerApi.onDidMaximizedGroupChange(() => setMaximized(props.api.isMaximized()))
    return () => sub.dispose()
  }, [props.api, props.containerApi])
  const groupId = props.group.id
  const setSlot = ctx.setToolbarSlot
  const slotRef = useCallback((el: HTMLDivElement | null) => setSlot(groupId, el), [groupId, setSlot])
  const active = props.activePanel
  const canSplit = props.panels.length > 1 && !!active
  return (
    <div className="ml-workspace-actions">
      <div className="ml-workspace-actions__toolbar" ref={slotRef} />
      <Tooltip title={t('workspace.splitRight')} placement="bottom" mouseEnterDelay={0.4}>
        <button
          type="button"
          className="ml-icon-btn ml-workspace-actions__btn ml-workspace-actions__btn--split"
          disabled={!canSplit}
          aria-label={t('workspace.splitRight')}
          onClick={() => active && ctx.splitPanel(active, 'right')}
        >
          <Icon icon={Columns2} variant="micro" />
        </button>
      </Tooltip>
      {ctx.split ? (
        <Tooltip title={maximized ? t('workspace.restore') : t('workspace.maximize')} placement="bottom" mouseEnterDelay={0.4}>
          <button
            type="button"
            className={`ml-icon-btn ml-workspace-actions__btn${maximized ? ' ml-icon-btn--active' : ''}`}
            aria-label={maximized ? t('workspace.restore') : t('workspace.maximize')}
            onClick={() => (maximized ? props.api.exitMaximized() : props.api.maximize())}
          >
            <Icon icon={maximized ? Minimize2 : Maximize2} variant="micro" />
          </button>
        </Tooltip>
      ) : null}
    </div>
  )
}

function Watermark(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="ml-workspace-panel ml-workspace-panel--center">
      <EmptyState title={t('workspace.emptyTitle')} description={t('workspace.emptyHint')} />
    </div>
  )
}

/* —— Workspace —— */

interface ResourceWorkspaceProps {
  clusterId: string
  namespace: string
  openResourceKinds: ResourceKind[]
  selectedResourceKind: ResourceKind | null
  openVirtualPages: VirtualPageKey[]
  selectedVirtualPage: VirtualPageKey | null
  renderVirtualPage?: (page: VirtualPageKey) => React.ReactNode
}

/**
 * Run a dockview call that adds panels. dockview builds its own tabs at once and hands each
 * panel's content to React; as a transition that content (a whole list) is built in slices that
 * leave room for frames and input, where a plain update built it in one blocking piece.
 */
function addPanelContent(add: () => void): void {
  startTransition(add)
}

/** Add a tab to the group in front (behind its current tab: the caller decides what to show). */
function addWorkspacePanel(
  dv: DockviewApi,
  id: string,
  t: (key: string, opts?: Record<string, unknown>) => string
): IDockviewPanel | undefined {
  const target = parsePanelId(id)
  if (!target) return undefined
  const group = dv.activeGroup ?? dv.groups[0]
  return dv.addPanel({
    id,
    component: target.type,
    title: tabLabel(target, t),
    // Kept in the DOM while hidden, so scroll positions survive switching tabs.
    renderer: 'always',
    inactive: true,
    ...(group ? { position: { referenceGroup: group } } : {})
  })
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const el = target
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || !!el.closest('.monaco-editor, .xterm')
}

/**
 * The cluster's tab workspace: resource lists, built-in pages and single resources as tabs that
 * can be dragged into side-by-side or stacked groups (dockview). Which lists and pages are open
 * still lives in the cluster store, so every way of opening them keeps working; this component
 * mirrors the store into dockview and sends tab clicks and closes back to it.
 */
export function ResourceWorkspace({
  clusterId,
  namespace,
  openResourceKinds,
  selectedResourceKind,
  openVirtualPages,
  selectedVirtualPage,
  renderVirtualPage
}: ResourceWorkspaceProps): React.JSX.Element {
  const { t } = useTranslation()
  const apiRef = useRef<DockviewApi | null>(null)
  const [api, setApi] = useState<DockviewApi | null>(null)
  const [groupCount, setGroupCount] = useState(1)
  const [toolbarSlots, setToolbarSlots] = useState<Record<string, HTMLElement | null>>({})
  // Live data follows what is on screen (both split panes); the keyboard follows the cluster in front.
  // Deferred like the view itself (ClusterTabBar): on a tab click this view stays on screen until
  // the next one is ready, and telling its lists they went idle would rebuild them for nothing.
  const isClusterActive = useDeferredValue(useClusterStore((s) => isClusterVisible(s, clusterId)))
  const isClusterInFront = useClusterStore((s) => s.activeClusterId === clusterId)
  const resources = useWorkspaceStore((s) => s.byCluster[clusterId]?.resources)
  const openResourceIds = useMemo(() => resources ?? [], [resources])
  const [prefsVersion, setPrefsVersion] = useState(0)
  // Pins live in the resource tab preferences (not in a store); prefsVersion re-reads them.
  const pinnedKinds = useMemo(
    () => (prefsVersion >= 0 ? useClusterStore.getState().getResourceTabPrefs(clusterId).pinned : []),
    [clusterId, prefsVersion]
  )

  const wantedIds = useMemo(
    () => storePanelIds(openResourceKinds, openVirtualPages, openResourceIds),
    [openResourceKinds, openVirtualPages, openResourceIds]
  )
  const storeActiveId = storeActivePanelId(selectedResourceKind, selectedVirtualPage)
  const latest = useRef({ wantedIds, storeActiveId, t })
  latest.current = { wantedIds, storeActiveId, t }
  // A resource just opened in its own tab. The reconcile that follows its store update must keep
  // it in front instead of bringing the selected list back over it.
  const openedResourceId = useRef<string | null>(null)
  /** Unhooks this component from dockview; set once dockview is ready. */
  const detachRef = useRef<(() => void) | null>(null)
  // Declared before dockview renders, so this cleanup runs while dockview is still intact.
  useEffect(
    () => () => {
      detachRef.current?.()
      detachRef.current = null
    },
    []
  )

  const setToolbarSlot = useCallback((groupId: string, el: HTMLElement | null) => {
    setToolbarSlots((prev) => (prev[groupId] === el ? prev : { ...prev, [groupId]: el }))
  }, [])

  /* Store → dockview: add/remove panels so the workspace shows exactly the open tabs. */
  const reconcile = useCallback((focusStoreActive: boolean) => {
    const dv = apiRef.current
    if (!dv) return
    const { wantedIds: want, storeActiveId: activeId, t: tr } = latest.current
    const { add, remove } = reconcilePanels(
      dv.panels.map((p) => p.id),
      want
    )
    for (const id of remove) {
      const panel = dv.getPanel(id)
      if (panel) dv.removePanel(panel)
    }
    addPanelContent(() => {
      for (const id of add) addWorkspacePanel(dv, id, tr)
    })
    const opened = openedResourceId.current ? dv.getPanel(openedResourceId.current) : undefined
    openedResourceId.current = null
    if (opened) {
      opened.api.setActive()
      return
    }
    if (!focusStoreActive || !activeId) return
    const panel = dv.getPanel(activeId)
    // Only bring it forward when it is hidden behind another tab of its own group; a tab that is
    // already showing (say in the other split) must not steal focus from where the user works.
    if (panel && panel.group.activePanel?.id !== panel.id) panel.api.setActive()
    else if (panel && add.length > 0 && add.includes(activeId)) panel.api.setActive()
  }, [])

  useEffect(() => {
    reconcile(true)
  }, [reconcile, wantedIds, storeActiveId, openResourceKinds, openVirtualPages, api])

  // Never leave the workspace empty: the classic tab bar opened Pods in that case too.
  useEffect(() => {
    if (openResourceKinds.length === 0 && openVirtualPages.length === 0 && openResourceIds.length === 0) {
      useClusterStore.getState().openResourceKind(clusterId, 'Pods')
    }
  }, [clusterId, openResourceKinds.length, openVirtualPages.length, openResourceIds.length])

  /* Closing: lists and pages close in the cluster store, single resources in the workspace store. */
  const closePanel = useCallback(
    (id: string) => {
      const target = parsePanelId(id)
      if (!target) return
      const cluster = useClusterStore.getState()
      const workspace = useWorkspaceStore.getState()
      if (target.type === 'kind') {
        if (cluster.getResourceTabPrefs(clusterId).pinned.includes(target.kind)) {
          void message.info(t('workspace.pinnedCannotClose'))
          return
        }
        cluster.closeResourceKind(clusterId, target.kind)
        workspace.noteClosed(clusterId, id)
      } else if (target.type === 'page') {
        cluster.closeVirtualPage(clusterId, target.page)
        workspace.noteClosed(clusterId, id)
      } else {
        workspace.closeResource(clusterId, id)
      }
    },
    [clusterId, t]
  )

  const closePanels = useCallback(
    (ids: string[]) => {
      const pinned = useClusterStore.getState().getResourceTabPrefs(clusterId).pinned
      for (const id of ids) {
        const target = parsePanelId(id)
        if (target?.type === 'kind' && pinned.includes(target.kind)) continue
        closePanel(id)
      }
    },
    [clusterId, closePanel]
  )

  const openTarget = useCallback(
    (target: WorkspaceTarget) => {
      const cluster = useClusterStore.getState()
      if (target.type === 'kind') cluster.openResourceKind(clusterId, target.kind)
      else if (target.type === 'page') cluster.openVirtualPage(clusterId, target.page)
      else {
        const id = panelIdFor(target)
        // Already open: the store does not change and no reconcile follows to consume the mark.
        if (!latest.current.wantedIds.includes(id)) openedResourceId.current = id
        useWorkspaceStore.getState().openResource(clusterId, id)
        const dv = apiRef.current
        if (!dv) return
        const panel = dv.getPanel(id) ?? addWorkspacePanel(dv, id, t)
        panel?.api.setActive()
      }
    },
    [clusterId, t]
  )

  const openResourceInTab = useCallback<OpenResourceInTab>(
    ({ kind, namespace: ns, name }) =>
      openTarget({ type: 'res', kind, namespace: isNamespaceScoped(kind) ? ns : '', name }),
    [openTarget]
  )

  const reopenClosed = useCallback(() => {
    const dv = apiRef.current
    const openIds = dv ? dv.panels.map((p) => p.id) : []
    const id = useWorkspaceStore.getState().takeRecentlyClosed(clusterId, openIds)
    const target = id ? parsePanelId(id) : null
    if (target) openTarget(target)
  }, [clusterId, openTarget])

  const togglePin = useCallback(
    (kind: ResourceKind) => {
      const store = useClusterStore.getState()
      const prefs = store.getResourceTabPrefs(clusterId)
      const pinned = prefs.pinned.includes(kind) ? prefs.pinned.filter((k) => k !== kind) : [...prefs.pinned, kind]
      store.updateResourceTabPrefs(clusterId, { pinned })
      setPrefsVersion((v) => v + 1)
    },
    [clusterId]
  )

  const splitPanel = useCallback((panel: IDockviewPanel, direction: 'right' | 'below') => {
    const dv = apiRef.current
    if (!dv || panel.group.panels.length < 2) return
    const group = dv.addGroup({ referenceGroup: panel.group, direction })
    panel.api.moveTo({ group })
    panel.api.setActive()
  }, [])

  /* dockview → store, layout persistence and group count. */
  const onReady = useCallback(
    (event: DockviewReadyEvent) => {
      const dv = event.api
      apiRef.current = dv
      const saved = useWorkspaceStore.getState().get(clusterId).layout
      if (saved) {
        // The fallback sits inside: a transition reports what its callback throws, it does not rethrow.
        addPanelContent(() => {
          try {
            dv.fromJSON(saved as Parameters<DockviewApi['fromJSON']>[0])
          } catch {
            dv.clear()
          }
        })
        // The cluster store does not keep every cluster's open tabs across restarts, the saved
        // layout does: put its tabs back into the store, or the store would trim a split away.
        const restored = dv.panels.map((p) => parsePanelId(p.id))
        useClusterStore.setState((state) => {
          const clusters = state.clusters.map((c) => {
            if (c.id !== clusterId) return c
            const kinds = [...c.openResourceKinds]
            const pages = [...c.openVirtualPages]
            for (const t of restored) {
              if (t?.type === 'kind' && !kinds.includes(t.kind)) kinds.push(t.kind)
              else if (t?.type === 'page' && !pages.includes(t.page)) pages.push(t.page)
            }
            return kinds.length === c.openResourceKinds.length && pages.length === c.openVirtualPages.length
              ? c
              : { ...c, openResourceKinds: kinds, openVirtualPages: pages }
          })
          // Nothing to put back (the usual case): the same state, so nobody who reads the clusters
          // renders again. A new array here rebuilt the sidebar and the tab strip on every switch.
          return clusters.every((c, i) => c === state.clusters[i]) ? state : { clusters }
        })
        // Until the store's update renders, a reconcile would still see the old tabs and close the
        // restored ones (then reopen them in the wrong group): count them as wanted already.
        const restoredIds = dv.panels.map((p) => p.id).filter((id) => parsePanelId(id)?.type !== 'res')
        latest.current = {
          ...latest.current,
          wantedIds: [...new Set([...latest.current.wantedIds, ...restoredIds])]
        }
      }
      setGroupCount(dv.groups.length)
      let timer: number | undefined
      const save = (): void => {
        timer = undefined
        useWorkspaceStore.getState().saveLayout(clusterId, dv.toJSON())
      }
      const subscriptions = [
        dv.onDidAddGroup(() => setGroupCount(dv.groups.length)),
        dv.onDidRemoveGroup(() => setGroupCount(dv.groups.length)),
        dv.onDidActivePanelChange(({ panel, origin }) => {
          if (!panel || origin !== 'user') return
          const target = parsePanelId(panel.id)
          const store = useClusterStore.getState()
          const cluster = store.clusters.find((c) => c.id === clusterId)
          if (!cluster) return
          if (target?.type === 'kind' && (cluster.selectedResourceKind !== target.kind || cluster.selectedVirtualPage)) {
            store.setSelectedResourceKind(clusterId, target.kind)
          } else if (target?.type === 'page' && cluster.selectedVirtualPage !== target.page) {
            store.setSelectedVirtualPage(clusterId, target.page)
          }
        }),
        dv.onDidLayoutChange(() => {
          window.clearTimeout(timer)
          timer = window.setTimeout(save, SAVE_DELAY_MS)
        })
      ]
      // Unmounting tears dockview down, which fires its own layout and group events: unhook first,
      // so nothing reaches this component or the saved layout afterwards. Save now, while the
      // layout is intact: dockview reports a change a tick later, so a split made just before
      // could still be on its way.
      detachRef.current = () => {
        for (const sub of subscriptions) sub.dispose()
        window.clearTimeout(timer)
        save()
      }
      setApi(dv)
    },
    [clusterId]
  )

  /* Keyboard: only for the cluster in front, never while typing. */
  useEffect(() => {
    if (!isClusterInFront) return
    function onKeyDown(e: KeyboardEvent): void {
      const dv = apiRef.current
      if (!dv || isEditable(e.target)) return
      const active = dv.activePanel
      const ctrl = e.ctrlKey || e.metaKey
      if (e.altKey && !ctrl && !e.shiftKey && e.key.toLowerCase() === 'w') {
        if (!active) return
        e.preventDefault()
        closePanel(active.id)
      } else if (e.altKey && !ctrl && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault()
        reopenClosed()
      } else if (e.altKey && !ctrl && !e.shiftKey && (e.key === '\\' || e.key === '-')) {
        if (!active) return
        e.preventDefault()
        splitPanel(active, e.key === '\\' ? 'right' : 'below')
      } else if (ctrl && !e.altKey && !e.shiftKey && (e.key === 'PageDown' || e.key === 'PageUp')) {
        e.preventDefault()
        if (e.key === 'PageDown') dv.activateNext()
        else dv.activatePrevious()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isClusterInFront, closePanel, reopenClosed, splitPanel])

  const ctx = useMemo<WorkspaceCtx>(
    () => ({
      clusterId,
      namespace,
      isClusterActive,
      split: groupCount > 1,
      pinnedKinds,
      toolbarSlots,
      setToolbarSlot,
      renderVirtualPage,
      closePanel,
      closePanels,
      togglePin,
      reopenClosed,
      splitPanel
    }),
    [
      clusterId,
      namespace,
      isClusterActive,
      groupCount,
      pinnedKinds,
      toolbarSlots,
      setToolbarSlot,
      renderVirtualPage,
      closePanel,
      closePanels,
      togglePin,
      reopenClosed,
      splitPanel
    ]
  )

  return (
    <Ctx.Provider value={ctx}>
      <OpenResourceInTabContext.Provider value={openResourceInTab}>
        <div className="ml-workspace">
          <DockviewReact
            theme={THEME}
            components={PANEL_COMPONENTS}
            defaultTabComponent={WorkspaceTab}
            rightHeaderActionsComponent={GroupActions}
            watermarkComponent={Watermark}
            disableFloatingGroups
            // No docking against the outer edges: near the top it drew a band over the whole tab
            // row. Splits come from dropping on a list's halves (or the split button).
            dndEdges={false}
            defaultRenderer="always"
            onReady={onReady}
          />
        </div>
      </OpenResourceInTabContext.Provider>
    </Ctx.Provider>
  )
}
