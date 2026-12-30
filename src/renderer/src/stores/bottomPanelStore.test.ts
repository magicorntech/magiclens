// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import type { ResourceListItem } from '@shared/types/resource'
import { EMPTY_PANEL, useBottomPanelStore } from './bottomPanelStore'

const store = () => useBottomPanelStore.getState()
const panel = (clusterId: string) => store().panels[clusterId] ?? EMPTY_PANEL
const item = (id: string): ResourceListItem => ({ id, name: id }) as ResourceListItem
const yaml = { title: 'new.yaml', clusterId: 'a', mode: 'create' as const, namespace: 'default', initialYaml: '', listQueryKey: [] }

beforeEach(() => useBottomPanelStore.setState({ panels: {} }))

describe('bottom panel store', () => {
  it('keeps each cluster its own tabs', () => {
    const first = store().addTerminalTab('a')
    store().addTerminalTab('a')
    store().addTerminalTab('b')
    expect(panel('a').tabs.map((tab) => tab.title)).toEqual(['Terminal 1', 'Terminal 2'])
    expect(panel('b').tabs.map((tab) => tab.title)).toEqual(['Terminal 1'])
    expect(panel('a').tabs[0].id).toBe(first)
    expect(panel('a').activeTabId).toBe(panel('a').tabs[1].id)
  })

  it('hiding keeps the terminals and closes editors and details', () => {
    const terminal = store().addTerminalTab('a')
    store().openYamlEditor('a', yaml)
    store().openResourceDetail('a', { clusterId: 'a', resourceKind: 'Pods', namespace: 'default', item: item('p1') })
    store().hide('a')
    expect(panel('a').hidden).toBe(true)
    expect(panel('a').tabs.map((tab) => tab.id)).toEqual([terminal])
    expect(panel('a').activeTabId).toBe(terminal)
  })

  it('hiding a panel without terminals just empties it', () => {
    store().openYamlEditor('a', yaml)
    store().hide('a')
    expect(panel('a')).toMatchObject({ tabs: [], activeTabId: null, hidden: false })
  })

  it('shows a hidden panel again when a tab is activated or opened', () => {
    const terminal = store().addTerminalTab('a')
    store().hide('a')
    store().setActiveTab('a', terminal)
    expect(panel('a').hidden).toBe(false)
    store().hide('a')
    store().openYamlEditor('a', yaml)
    expect(panel('a').hidden).toBe(false)
    store().hide('a')
    store().show('a')
    expect(panel('a').hidden).toBe(false)
  })

  it('ignores activating a tab that is not there', () => {
    store().addTerminalTab('a')
    const before = panel('a')
    store().setActiveTab('a', 'missing')
    expect(panel('a')).toBe(before)
  })

  it('closing the active tab activates the one before it, and the last tab leaves nothing hidden', () => {
    const one = store().addTerminalTab('a')
    const two = store().addTerminalTab('a')
    store().closeTab('a', two)
    expect(panel('a').activeTabId).toBe(one)
    store().hide('a')
    store().closeTab('a', one)
    expect(panel('a')).toMatchObject({ tabs: [], activeTabId: null, hidden: false })
  })

  it('gives a running terminal its tab back once, and numbers the next one after it', () => {
    store().adoptTerminal('a', 'term-7', 'Terminal 3')
    store().adoptTerminal('a', 'term-7', 'Terminal 3')
    expect(panel('a').tabs).toHaveLength(1)
    expect(panel('a').activeTabId).toBe('term-7')
    store().addTerminalTab('a')
    expect(panel('a').tabs[1].title).toBe('Terminal 4')
  })

  it('reuses the open detail of the same item, and one node detail follows the node clicked', () => {
    const open = (kind: 'Pods' | 'Nodes', id: string): void =>
      store().openResourceDetail('a', { clusterId: 'a', resourceKind: kind, namespace: '', item: item(id) })
    open('Pods', 'p1')
    open('Pods', 'p2')
    open('Pods', 'p1')
    expect(panel('a').tabs.map((tab) => tab.title)).toEqual(['p1', 'p2'])
    expect(panel('a').activeTabId).toBe(panel('a').tabs[0].id)
    open('Nodes', 'n1')
    open('Nodes', 'n2')
    expect(panel('a').tabs.map((tab) => tab.title)).toEqual(['p1', 'p2', 'n2'])
  })
})
