import { describe, expect, it } from 'vitest'
import {
  panelIdFor,
  parsePanelId,
  popRecentlyClosed,
  pushRecentlyClosed,
  reconcilePanels,
  storeActivePanelId,
  storePanelIds
} from './resourceWorkspaceModel'

describe('resource workspace identity', () => {
  it('round-trips every kind of tab through its panel id', () => {
    const targets = [
      { type: 'kind', kind: 'Pods' },
      { type: 'page', page: 'topology' },
      { type: 'res', kind: 'Pods', namespace: 'payments', name: 'checkout-api-7d9f4' },
      { type: 'res', kind: 'Nodes', namespace: '', name: 'ip-10-0-1-23.ec2.internal' },
      { type: 'res', kind: 'ConfigMaps', namespace: 'a/b', name: 'x/y z' }
    ] as const
    for (const target of targets) {
      expect(parsePanelId(panelIdFor(target))).toEqual(target)
    }
  })

  it('gives the same resource the same id, so it opens once', () => {
    const a = panelIdFor({ type: 'res', kind: 'Pods', namespace: 'web', name: 'web-1' })
    const b = panelIdFor({ type: 'res', kind: 'Pods', namespace: 'web', name: 'web-1' })
    const otherNs = panelIdFor({ type: 'res', kind: 'Pods', namespace: 'api', name: 'web-1' })
    expect(a).toBe(b)
    expect(a).not.toBe(otherNs)
  })

  it('rejects ids it does not know', () => {
    expect(parsePanelId('nope')).toBeNull()
    expect(parsePanelId('kind:')).toBeNull()
    expect(parsePanelId('res:Pods/ns')).toBeNull()
    expect(parsePanelId('other:x')).toBeNull()
  })
})

describe('syncing the workspace with the cluster store', () => {
  it('lists the store tabs in order and picks the front one', () => {
    expect(storePanelIds(['Pods', 'Deployments'], ['topology'], ['res:Pods/web/web-1'])).toEqual([
      'kind:Pods',
      'kind:Deployments',
      'page:topology',
      'res:Pods/web/web-1'
    ])
    expect(storeActivePanelId('Pods', null)).toBe('kind:Pods')
    expect(storeActivePanelId('Pods', 'topology')).toBe('page:topology')
    expect(storeActivePanelId(null, null)).toBeNull()
  })

  it('adds what is missing and removes what was closed elsewhere', () => {
    expect(reconcilePanels(['kind:Pods', 'kind:Services'], ['kind:Pods', 'page:topology'])).toEqual({
      add: ['page:topology'],
      remove: ['kind:Services']
    })
    expect(reconcilePanels(['kind:Pods'], ['kind:Pods'])).toEqual({ add: [], remove: [] })
  })
})

describe('reopen closed tab', () => {
  it('keeps the newest last, without duplicates', () => {
    let stack: string[] = []
    stack = pushRecentlyClosed(stack, 'kind:Pods')
    stack = pushRecentlyClosed(stack, 'page:topology')
    stack = pushRecentlyClosed(stack, 'kind:Pods')
    expect(stack).toEqual(['page:topology', 'kind:Pods'])
  })

  it('is bounded', () => {
    let stack: string[] = []
    for (let i = 0; i < 50; i++) stack = pushRecentlyClosed(stack, `res:Pods/ns/p${i}`)
    expect(stack).toHaveLength(20)
    expect(stack.at(-1)).toBe('res:Pods/ns/p49')
  })

  it('skips tabs that are open again', () => {
    const result = popRecentlyClosed(['kind:Pods', 'page:topology'], ['page:topology'])
    expect(result).toEqual({ id: 'kind:Pods', stack: [] })
    expect(popRecentlyClosed([], [])).toEqual({ id: null, stack: [] })
  })
})
