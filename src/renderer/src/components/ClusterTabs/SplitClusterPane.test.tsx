// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import { useClusterStore, type ClusterEntry } from '../../stores/clusterStore'
import { SplitClusterPane } from './SplitClusterPane'

// The pane's own wiring is under test, not the cluster view inside it.
vi.mock('../../pages/ClusterView', () => ({
  ClusterView: ({ clusterId }: { clusterId: string }) => <div data-testid={`view-${clusterId}`} />
}))

const cluster = (id: string): ClusterEntry => ({
  id,
  customName: `Cluster ${id}`,
  contextName: id,
  source: { type: 'file', filePath: `/tmp/${id}` },
  isFavorite: false,
  status: 'connected',
  selectedNamespace: 'ALL',
  selectedResourceKind: null,
  openResourceKinds: [],
  openVirtualPages: [],
  selectedVirtualPage: null,
  resourceFocus: null,
  pendingNavigation: null
})

describe('SplitClusterPane', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    useClusterStore.setState({
      clusters: [cluster('a'), cluster('b')],
      openedTabs: ['a', 'b'],
      activeClusterId: 'a',
      splitView: true,
      splitLeftClusterId: 'a',
      splitRightClusterId: 'b',
      focusedSplitPane: 'left'
    })
  })

  afterEach(cleanup)

  it('bug 7: names its side in the current language', async () => {
    const { rerender } = render(<SplitClusterPane clusterId="a" pane="left" focused />)
    expect(screen.getByText('Left')).toBeTruthy()
    rerender(<SplitClusterPane clusterId="a" pane="right" focused />)
    expect(screen.getByText('Right')).toBeTruthy()

    await i18n.changeLanguage('tr')
    rerender(<SplitClusterPane clusterId="a" pane="left" focused={false} />)
    expect(screen.getByText('Sol')).toBeTruthy()
    rerender(<SplitClusterPane clusterId="a" pane="right" focused={false} />)
    expect(screen.getByText('Sağ')).toBeTruthy()
  })

  it('marks the focused pane, and only that one', () => {
    const { container, rerender } = render(<SplitClusterPane clusterId="a" pane="left" focused />)
    const focusedClasses = (): number =>
      container.querySelectorAll(
        '.ml-split-cluster-column--focused, .ml-split-cluster-pane-label.is-focused, .ml-split-cluster-pane--focused'
      ).length
    expect(focusedClasses()).toBe(3)
    rerender(<SplitClusterPane clusterId="a" pane="left" focused={false} />)
    expect(focusedClasses()).toBe(0)
  })

  it('bug 1: pressing inside a pane focuses it and brings its cluster in front', () => {
    render(<SplitClusterPane clusterId="b" pane="right" focused={false} />)
    fireEvent.mouseDown(screen.getByTestId('view-b'))
    expect(useClusterStore.getState().focusedSplitPane).toBe('right')
    expect(useClusterStore.getState().activeClusterId).toBe('b')
  })

  it('bug 1: pressing the pane label focuses it too', () => {
    render(<SplitClusterPane clusterId="b" pane="right" focused={false} />)
    fireEvent.mouseDown(screen.getByText('Cluster b'))
    expect(useClusterStore.getState().activeClusterId).toBe('b')
  })
})
