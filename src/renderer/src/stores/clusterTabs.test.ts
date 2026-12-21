import { beforeEach, describe, expect, it } from 'vitest'
import { tabPositionShortcut } from '../hooks/useAppShortcuts'
import { filterTabsByQuery } from '../utils/resourceTabPreferences'
import { useClusterStore } from './clusterStore'

const key = (k: string, mods: Partial<Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods
})

describe('tabPositionShortcut', () => {
  it('reads Ctrl or Cmd with a digit from 1 to 9', () => {
    expect(tabPositionShortcut(key('1', { ctrlKey: true }))).toBe(1)
    expect(tabPositionShortcut(key('9', { metaKey: true }))).toBe(9)
  })

  it('ignores 0, plain digits and other modifiers', () => {
    expect(tabPositionShortcut(key('0', { ctrlKey: true }))).toBeNull()
    expect(tabPositionShortcut(key('3'))).toBeNull()
    expect(tabPositionShortcut(key('3', { ctrlKey: true, shiftKey: true }))).toBeNull()
    expect(tabPositionShortcut(key('3', { ctrlKey: true, altKey: true }))).toBeNull()
  })
})

describe('activateTabAt', () => {
  beforeEach(() => {
    useClusterStore.setState({ openedTabs: ['a', 'b', 'c'], activeClusterId: 'a', activeView: 'clusters' })
  })

  it('opens the tab at that position and shows the tabs view', () => {
    useClusterStore.getState().activateTabAt(2)
    expect(useClusterStore.getState().activeClusterId).toBe('b')
    expect(useClusterStore.getState().activeView).toBe('tabs')
  })

  it('opens the last tab for 9, as a browser does', () => {
    useClusterStore.getState().activateTabAt(9)
    expect(useClusterStore.getState().activeClusterId).toBe('c')
  })

  it('does nothing for a position past the last tab', () => {
    useClusterStore.getState().activateTabAt(5)
    expect(useClusterStore.getState().activeClusterId).toBe('a')
    expect(useClusterStore.getState().activeView).toBe('clusters')
  })
})

describe('filterTabsByQuery', () => {
  const tabs = [{ label: 'Pods' }, { label: 'StatefulSets' }, { label: 'DaemonSets' }]

  it('matches part of a name in any case', () => {
    expect(filterTabsByQuery(tabs, ' SET ').map((t) => t.label)).toEqual(['StatefulSets', 'DaemonSets'])
  })

  it('keeps every tab for an empty query', () => {
    expect(filterTabsByQuery(tabs, '')).toBe(tabs)
  })
})
