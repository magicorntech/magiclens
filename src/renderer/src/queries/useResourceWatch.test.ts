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
})
