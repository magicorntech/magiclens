// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { message } from 'antd'
import { useContext } from 'react'
import i18n from '../../i18n'
import { useClusterStore } from '../../stores/clusterStore'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { OpenResourceInTabContext } from '../../workspace/workspaceContext'
import { ResourceWorkspace } from './ResourceWorkspace'

/** How many times each stub list was built, by kind. */
const listRenders = vi.hoisted(() => ({ byKind: {} as Record<string, number> }))

// The workspace is what is under test; the lists and detail views inside its tabs are stubs.
vi.mock('../ResourceTable/ResourceTable', () => ({
  ResourceTable: ({ kind, namespace, isActive }: { kind: string; namespace: string; isActive: boolean }) => {
    const openInTab = useContext(OpenResourceInTabContext)
    listRenders.byKind[kind] = (listRenders.byKind[kind] ?? 0) + 1
    return (
      <div data-testid={`table-${kind}`} data-namespace={namespace} data-active={String(isActive)}>
        <button type="button" onClick={() => openInTab?.({ kind: 'Pods', namespace: 'shop', name: 'web-1' } as never)}>
          open web-1
        </button>
      </div>
    )
  }
}))
vi.mock('../ResourceTable/ResourceDetailPanel', () => ({
  ResourceDetailPanel: ({ item }: { item: { name: string } }) => <div data-testid="detail">{item.name}</div>
}))
vi.mock('../../queries/useResourceList', () => ({
  useResourceList: () => ({ data: { items: [{ name: 'web-1', namespace: 'shop' }] }, isLoading: false })
}))

// jsdom has no PointerEvent; dockview activates a tab on a primary-button pointerdown.
class TestPointerEvent extends MouseEvent {}
for (const [name, value] of [
  ['ResizeObserver', class { observe(): void {} unobserve(): void {} disconnect(): void {} }],
  ['PointerEvent', TestPointerEvent]
] as const) {
  if (!(name in globalThis)) Object.defineProperty(globalThis, name, { value, configurable: true })
}
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false
  })) as unknown as typeof window.matchMedia
}

const ID = 'test-cluster'

function cluster() {
  return useClusterStore.getState().clusters.find((c) => c.id === ID)!
}

function Harness(): React.JSX.Element | null {
  const c = useClusterStore((s) => s.clusters.find((x) => x.id === ID))
  if (!c) return null
  return (
    <ResourceWorkspace
      clusterId={ID}
      namespace={c.selectedNamespace}
      openResourceKinds={c.openResourceKinds}
      selectedResourceKind={c.selectedResourceKind}
      openVirtualPages={c.openVirtualPages}
      selectedVirtualPage={c.selectedVirtualPage}
      renderVirtualPage={(page) => <div data-testid={`page-${page}`} />}
    />
  )
}

function tabLabels(): string[] {
  return [...document.querySelectorAll('.dv-tab')].map((el) => el.textContent?.trim() ?? '')
}

function activeTabs(): string[] {
  return [...document.querySelectorAll('.dv-tab.dv-active-tab')].map((el) => el.textContent?.trim() ?? '')
}

function tab(label: string): HTMLElement {
  const el = [...document.querySelectorAll<HTMLElement>('.dv-tab')].find((t) => t.textContent?.trim() === label)
  if (!el) throw new Error(`no tab ${label}: ${tabLabels().join(', ')}`)
  return el
}

/** dockview activates a tab one animation frame after a primary-button pointerdown. */
async function clickTab(label: string): Promise<void> {
  fireEvent.pointerDown(tab(label), { button: 0 })
  fireEvent.click(tab(label))
  await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
}

function key(init: KeyboardEventInit): void {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }))
  })
}

describe('Cluster tab workspace', () => {
  beforeEach(() => {
    void i18n.changeLanguage('en')
    localStorage.clear()
    listRenders.byKind = {}
    useWorkspaceStore.setState({ enabled: true, byCluster: {} })
    useClusterStore.setState({
      activeClusterId: ID,
      clusters: [
        {
          id: ID,
          status: 'connected',
          selectedNamespace: 'ALL',
          openResourceKinds: ['Pods', 'Deployments'],
          selectedResourceKind: 'Pods',
          openVirtualPages: ['topology'],
          selectedVirtualPage: null
        } as never
      ]
    })
  })
  afterEach(() => cleanup())

  it('shows the open lists and pages as tabs, with the selected one in front', () => {
    render(<Harness />)
    expect(tabLabels()).toEqual(['Pods', 'Deployments', 'Topology'])
    expect(activeTabs()).toEqual(['Pods'])
    expect(screen.getByTestId('table-Pods')).toBeTruthy()
  })

  it('keeps hidden lists mounted but idle, so they keep their state without fetching', async () => {
    render(<Harness />)
    expect(screen.getByTestId('table-Pods').dataset.active).toBe('true')
    expect(screen.getByTestId('table-Deployments').dataset.active).toBe('false')
    await clickTab('Deployments')
    expect(screen.getByTestId('table-Pods').dataset.active).toBe('false')
    expect(screen.getByTestId('table-Deployments').dataset.active).toBe('true')
  })

  it('follows the store when something else opens or selects a tab', () => {
    render(<Harness />)
    act(() => useClusterStore.getState().openResourceKind(ID, 'Services'))
    expect(tabLabels()).toEqual(['Pods', 'Deployments', 'Topology', 'Services'])
    expect(activeTabs()).toEqual(['Services'])
    act(() => useClusterStore.getState().setSelectedVirtualPage(ID, 'topology'))
    expect(activeTabs()).toEqual(['Topology'])
    expect(screen.getByTestId('page-topology')).toBeTruthy()
  })

  it('selects in the store when a tab is clicked', async () => {
    render(<Harness />)
    await clickTab('Deployments')
    expect(cluster().selectedResourceKind).toBe('Deployments')
    expect(screen.getByTestId('table-Deployments')).toBeTruthy()
    await clickTab('Topology')
    expect(cluster().selectedVirtualPage).toBe('topology')
  })

  it('closes through the store and reopens the last closed tab', () => {
    render(<Harness />)
    fireEvent.click(screen.getByLabelText('Close Deployments'))
    expect(cluster().openResourceKinds).toEqual(['Pods'])
    expect(tabLabels()).toEqual(['Pods', 'Topology'])
    key({ key: 'T', altKey: true, shiftKey: true })
    expect(cluster().openResourceKinds).toEqual(['Pods', 'Deployments'])
    expect(tabLabels()).toContain('Deployments')
  })

  it('closes on middle click', () => {
    render(<Harness />)
    fireEvent(tab('Topology').querySelector('.ml-workspace-tab')!, new MouseEvent('auxclick', { bubbles: true, button: 1 }))
    expect(cluster().openVirtualPages).toEqual([])
    expect(tabLabels()).toEqual(['Pods', 'Deployments'])
  })

  it('keeps a pinned tab open', () => {
    useClusterStore.getState().updateResourceTabPrefs(ID, { pinned: ['Pods'] })
    render(<Harness />)
    expect(screen.queryByLabelText('Close Pods')).toBeNull()
    expect(screen.getByLabelText('Pinned')).toBeTruthy()
    act(() => {
      tab('Pods').focus()
    })
    key({ key: 'w', altKey: true })
    expect(cluster().openResourceKinds).toContain('Pods')
    // The refusal shows a toast in antd's own root, which closes itself 3 s later: close it now,
    // or that close can run after the test environment is gone and fail the whole run.
    act(() => message.destroy())
  })

  it('opens a resource in its own tab once, whatever opens it', () => {
    render(<Harness />)
    fireEvent.click(screen.getAllByText('open web-1')[0])
    fireEvent.click(screen.getAllByText('open web-1')[0])
    const resourceTabs = tabLabels().filter((l) => l.startsWith('web-1'))
    expect(resourceTabs).toEqual(['web-1shop'])
    expect(useWorkspaceStore.getState().get(ID).resources).toEqual(['res:Pods/shop/web-1'])
    expect(screen.getByTestId('detail').textContent).toBe('web-1')
  })

  it('puts a resource opened in a new tab in front of the list it came from', () => {
    render(<Harness />)
    fireEvent.click(screen.getAllByText('open web-1')[0])
    expect(activeTabs()).toEqual(['web-1shop'])
    // The list stays selected in the store; that alone must not pull it back in front.
    expect(cluster().selectedResourceKind).toBe('Pods')
  })

  it('splits the active tab into a second group and keeps both tabs open', () => {
    render(<Harness />)
    key({ key: '\\', altKey: true })
    expect(document.querySelectorAll('.dv-groupview')).toHaveLength(2)
    expect(tabLabels().sort()).toEqual(['Deployments', 'Pods', 'Topology'])
    expect(cluster().openResourceKinds).toEqual(['Pods', 'Deployments'])
  })

  it('brings back a saved split after a restart, even when the store forgot its tabs', async () => {
    const first = render(<Harness />)
    key({ key: '\\', altKey: true })
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 600)))
    first.unmount()
    // After a restart the cluster store only knows the selected list.
    useClusterStore.setState({
      clusters: [{ ...cluster(), openResourceKinds: ['Pods'], openVirtualPages: [] } as never]
    })
    render(<Harness />)
    expect(document.querySelectorAll('.dv-groupview')).toHaveLength(2)
    expect(tabLabels().sort()).toEqual(['Deployments', 'Pods', 'Topology'])
    expect([...cluster().openResourceKinds].sort()).toEqual(['Deployments', 'Pods'])
  })

  it('builds a list once when it opens: the toolbar slot arriving after it does not build it again', () => {
    render(<Harness />)
    expect(screen.getByTestId('table-Pods').dataset.active).toBe('true')
    expect(listRenders.byKind.Pods).toBe(1)
  })

  it('leaves the cluster store as it is when a saved layout holds nothing the store lacks', async () => {
    const first = render(<Harness />)
    key({ key: '\\', altKey: true })
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 600)))
    first.unmount()
    const clusters = useClusterStore.getState().clusters
    render(<Harness />)
    expect(document.querySelectorAll('.dv-groupview')).toHaveLength(2)
    expect(useClusterStore.getState().clusters).toBe(clusters)
  })

  it('saves a pending layout on unmount and nothing after it', async () => {
    const view = render(<Harness />)
    key({ key: '\\', altKey: true })
    view.unmount()
    const saved = useWorkspaceStore.getState().get(ID).layout as { grid?: unknown } | undefined
    expect(JSON.stringify(saved?.grid)).toContain('kind:Deployments')
    expect(JSON.stringify(saved)).toContain('kind:Pods')
    // Tearing dockview down must not schedule another save over the one just made.
    const before = useWorkspaceStore.getState().get(ID).layout
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 600)))
    expect(useWorkspaceStore.getState().get(ID).layout).toBe(before)
  })

  it('saves only the layout, after a short pause', async () => {
    render(<Harness />)
    fireEvent.click(screen.getAllByText('open web-1')[0])
    key({ key: '\\', altKey: true })
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 600)))
    const saved = JSON.stringify(useWorkspaceStore.getState().get(ID).layout)
    expect(saved).toContain('kind:Pods')
    // Tab ids and titles only: what a resource holds never reaches storage.
    expect(saved).toContain('res:Pods/shop/web-1')
    expect(saved).not.toContain('data-testid')
  })
})
