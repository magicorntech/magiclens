import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import type { ResourceWatchEventPayload, ResourceWatchStatus } from '@shared/types/resourceWatch'
import { acquireResourceWatch } from './useResourceWatch'

type StatusPayload = { sessionId: string; status: ResourceWatchStatus; error?: string }

function fakeWatchApi() {
  const eventListeners = new Set<(p: ResourceWatchEventPayload) => void>()
  const statusListeners = new Set<(p: StatusPayload) => void>()
  type WatchCall = (req: { sessionId: string }) => Promise<{ ok: true }>
  const start = vi.fn<WatchCall>(async () => ({ ok: true }))
  const stop = vi.fn<WatchCall>(async () => ({ ok: true }))
  const api = {
    resource: {
      watch: {
        start,
        stop,
        onEvent: (cb: (p: ResourceWatchEventPayload) => void) => {
          eventListeners.add(cb)
          return () => eventListeners.delete(cb)
        },
        onStatus: (cb: (p: StatusPayload) => void) => {
          statusListeners.add(cb)
          return () => statusListeners.delete(cb)
        }
      }
    }
  }
  return {
    api,
    start,
    stop,
    emitStatus: (p: StatusPayload) => statusListeners.forEach((cb) => cb(p)),
    emitEvent: (p: ResourceWatchEventPayload) => eventListeners.forEach((cb) => cb(p))
  }
}

describe('acquireResourceWatch', () => {
  let fake: ReturnType<typeof fakeWatchApi>
  const queryClient = new QueryClient()
  const queryKey = ['resource-list', 'c1', 'ALL', 'Pods']
  const target = { type: 'builtin', kind: 'Pods' } as const

  beforeEach(() => {
    fake = fakeWatchApi()
    vi.stubGlobal('window', { api: fake.api })
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0))
    vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shares one session between screens watching the same list', async () => {
    const a = vi.fn()
    const b = vi.fn()
    const releaseA = acquireResourceWatch(queryClient, queryKey, 'c1', 'ALL', target, a)
    const releaseB = acquireResourceWatch(queryClient, queryKey, 'c1', 'ALL', target, b)
    expect(fake.start).toHaveBeenCalledTimes(1)

    const sessionId = fake.start.mock.calls[0][0].sessionId
    fake.emitStatus({ sessionId, status: 'live' })
    expect(a).toHaveBeenLastCalledWith('live')
    expect(b).toHaveBeenLastCalledWith('live')

    // One screen leaving must not stop the other's watch.
    releaseA()
    expect(fake.stop).not.toHaveBeenCalled()
    fake.emitStatus({ sessionId, status: 'reconnecting' })
    expect(b).toHaveBeenLastCalledWith('reconnecting')

    releaseB()
    expect(fake.stop).toHaveBeenCalledTimes(1)
    expect(fake.stop).toHaveBeenCalledWith({ sessionId })
  })

  it('gives a screen that joins late the current status', () => {
    const releaseA = acquireResourceWatch(queryClient, queryKey, 'c1', 'ALL', target, vi.fn())
    const sessionId = fake.start.mock.calls[0][0].sessionId
    fake.emitStatus({ sessionId, status: 'live' })
    const late = vi.fn()
    const releaseLate = acquireResourceWatch(queryClient, queryKey, 'c1', 'ALL', target, late)
    expect(late).toHaveBeenLastCalledWith('live')
    releaseA()
    releaseLate()
  })

  it('starts a fresh session after everyone left', () => {
    acquireResourceWatch(queryClient, queryKey, 'c1', 'ALL', target, vi.fn())()
    acquireResourceWatch(queryClient, queryKey, 'c1', 'ALL', target, vi.fn())()
    expect(fake.start).toHaveBeenCalledTimes(2)
    expect(fake.stop).toHaveBeenCalledTimes(2)
  })

  it('shares the session between lists the main process watches as one', async () => {
    // A "default,kube-system" selection lists ALL namespaces and filters on read, so main keys it
    // the same as the ALL list: two sessions would make main stop the first one silently.
    const allKey = ['resource-list', 'c1', 'ALL', 'Pods']
    const pickedKey = ['resource-list', 'c1', 'default,kube-system', 'Pods']
    queryClient.setQueryData(allKey, { items: [] })
    queryClient.setQueryData(pickedKey, { items: [] })
    const releaseAll = acquireResourceWatch(queryClient, allKey, 'c1', 'ALL', target, vi.fn())
    const releasePicked = acquireResourceWatch(queryClient, pickedKey, 'c1', 'ALL', target, vi.fn())
    expect(fake.start).toHaveBeenCalledTimes(1)

    const sessionId = fake.start.mock.calls[0][0].sessionId
    fake.emitEvent({ sessionId, changes: [{ op: 'upsert', item: { id: 'p2', name: 'p2' } as never }] })
    await new Promise((r) => setTimeout(r, 5))
    expect((queryClient.getQueryData(allKey) as { items: unknown[] }).items).toHaveLength(1)
    expect((queryClient.getQueryData(pickedKey) as { items: unknown[] }).items).toHaveLength(1)

    // The remaining list keeps receiving changes after the other screen leaves.
    releaseAll()
    expect(fake.stop).not.toHaveBeenCalled()
    fake.emitEvent({ sessionId, changes: [{ op: 'upsert', item: { id: 'p3', name: 'p3' } as never }] })
    await new Promise((r) => setTimeout(r, 5))
    expect((queryClient.getQueryData(pickedKey) as { items: unknown[] }).items).toHaveLength(2)
    expect((queryClient.getQueryData(allKey) as { items: unknown[] }).items).toHaveLength(1)
    releasePicked()
    expect(fake.stop).toHaveBeenCalledTimes(1)
  })

  it('applies each change batch to the shared list once', async () => {
    queryClient.setQueryData(queryKey, { items: [] })
    const releaseA = acquireResourceWatch(queryClient, queryKey, 'c1', 'ALL', target, vi.fn())
    const releaseB = acquireResourceWatch(queryClient, queryKey, 'c1', 'ALL', target, vi.fn())
    const sessionId = fake.start.mock.calls[0][0].sessionId
    fake.emitEvent({
      sessionId,
      changes: [{ op: 'upsert', item: { id: 'p1', name: 'p1' } as never }]
    })
    await new Promise((r) => setTimeout(r, 5))
    expect((queryClient.getQueryData(queryKey) as { items: unknown[] }).items).toHaveLength(1)
    releaseA()
    releaseB()
  })

  describe('the watch\'s own list', () => {
    const item = (id: string) => ({ id, name: id }) as never
    const ids = (key: unknown[]): string[] =>
      (queryClient.getQueryData(key) as { items: { id: string }[] }).items.map((entry) => entry.id)
    const flushed = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))
    let release: (() => void)[] = []
    const acquire = (key: unknown[]): string => {
      release.push(acquireResourceWatch(queryClient, key, 'c1', 'ALL', target, vi.fn()))
      return fake.start.mock.calls[0][0].sessionId
    }

    beforeEach(() => {
      release = []
      queryClient.clear()
    })
    afterEach(() => release.forEach((fn) => fn()))

    it('drops what was deleted while nothing watched the list', async () => {
      // Cached by an earlier visit; "gone" was deleted while the panel was hidden.
      queryClient.setQueryData(queryKey, { items: [item('kept'), item('gone')] })
      const sessionId = acquire(queryKey)
      fake.emitEvent({ sessionId, changes: [{ op: 'upsert', item: item('kept') }] })
      await flushed()
      // Until the watch has listed everything, nothing says "gone" is gone.
      expect(ids(queryKey)).toEqual(['kept', 'gone'])

      fake.emitEvent({ sessionId, changes: [{ op: 'upsert', item: item('new') }], synced: true })
      await flushed()
      expect(ids(queryKey)).toEqual(['kept', 'new'])

      // After that the list is patched as before.
      fake.emitEvent({ sessionId, changes: [{ op: 'delete', id: 'kept' }] })
      await flushed()
      expect(ids(queryKey)).toEqual(['new'])
    })

    it('does not let a fetch that began before the list put deleted objects back', async () => {
      let land: (data: unknown) => void = () => {}
      const fetching = queryClient.fetchQuery({ queryKey, queryFn: () => new Promise((resolve) => (land = resolve)) })
      const sessionId = acquire(queryKey)
      fake.emitEvent({ sessionId, changes: [{ op: 'upsert', item: item('kept') }], synced: true })
      await flushed()
      expect(ids(queryKey)).toEqual(['kept'])

      // Read from the cluster before the watch listed it: still holds an object deleted since.
      land({ items: [item('kept'), item('gone')] })
      await fetching
      await flushed()
      expect(ids(queryKey)).toEqual(['kept'])
    })

    it('leaves a fetch made after the list as it came back', async () => {
      const sessionId = acquire(queryKey)
      fake.emitEvent({ sessionId, changes: [{ op: 'upsert', item: item('kept') }], synced: true })
      await flushed()
      await queryClient.fetchQuery({ queryKey, queryFn: async () => ({ items: [item('kept'), item('later')] }) })
      await flushed()
      expect(ids(queryKey)).toEqual(['kept', 'later'])
    })

    it('gives a list that joins a running watch what the watch knows', async () => {
      const sessionId = acquire(queryKey)
      fake.emitEvent({ sessionId, changes: [{ op: 'upsert', item: item('kept') }], synced: true })
      await flushed()

      // Another namespace selection over the same watch, cached before with an object since deleted.
      const pickedKey = ['resource-list', 'c1', 'default,kube-system', 'Pods']
      queryClient.setQueryData(pickedKey, { items: [item('kept'), item('gone')] })
      acquire(pickedKey)
      expect(ids(pickedKey)).toEqual(['kept'])
    })

    it('starts from nothing again after everyone left', async () => {
      const first = acquire(queryKey)
      fake.emitEvent({ sessionId: first, changes: [{ op: 'upsert', item: item('old') }], synced: true })
      await flushed()
      release.splice(0).forEach((fn) => fn())

      release.push(acquireResourceWatch(queryClient, queryKey, 'c1', 'ALL', target, vi.fn()))
      const second = fake.start.mock.calls[1][0].sessionId
      // Not synced yet: the cached list stays until the new watch has listed.
      expect(ids(queryKey)).toEqual(['old'])
      fake.emitEvent({ sessionId: second, changes: [{ op: 'upsert', item: item('fresh') }], synced: true })
      await flushed()
      expect(ids(queryKey)).toEqual(['fresh'])
    })
  })
})
