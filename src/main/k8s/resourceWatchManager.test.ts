import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Handler = (arg?: unknown) => void

interface FakeInformer {
  handlers: Record<string, Handler[]>
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  emit: (event: string, arg?: unknown) => void
}

const informers: FakeInformer[] = []

vi.mock('@kubernetes/client-node', () => ({
  makeInformer: () => {
    const informer: FakeInformer = {
      handlers: {},
      start: vi.fn(async () => {}),
      stop: vi.fn(async () => {}),
      emit: (event, arg) => (informer.handlers[event] ?? []).forEach((h) => h(arg))
    }
    const api = {
      ...informer,
      on: (event: string, h: Handler) => {
        ;(informer.handlers[event] ??= []).push(h)
      }
    }
    informers.push(informer)
    return api
  }
}))

vi.mock('./clusterManager', () => ({ clusterManager: { get: () => ({ kc: {} }) } }))
vi.mock('./resourceRegistry', () => ({
  resourceRegistry: { Pods: { gvk: {}, listRaw: async () => ({ items: [] }), toItem: (o: unknown) => o } },
  buildWatchPath: () => '/api/v1/pods'
}))
vi.mock('./dynamicResourceService', () => ({ listDynamicResourcesRaw: async () => ({ items: [] }), toDynamicItem: (o: unknown) => o }))

const { resourceWatchManager } = await import('./resourceWatchManager')

function fakeSender() {
  const statuses: string[] = []
  return {
    statuses,
    sender: {
      id: 1,
      isDestroyed: () => false,
      send: (_channel: string, payload: { status?: string }) => {
        if (payload.status) statuses.push(payload.status)
      }
    }
  }
}

async function startWatch(sessionId: string) {
  const { sender, statuses } = fakeSender()
  await resourceWatchManager.start(
    { sessionId, clusterId: 'c1', namespace: 'ALL', target: { type: 'builtin', kind: 'Pods' } } as never,
    sender as never
  )
  return { informer: informers[informers.length - 1], statuses }
}

const networkError = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })

describe('resource watch retries', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    informers.length = 0
  })

  afterEach(() => {
    resourceWatchManager.stop('s1')
    vi.useRealTimers()
  })

  it('does not count a reconnect attempt as a success', async () => {
    const { informer, statuses } = await startWatch('s1')
    informer.emit('connect')
    expect(statuses.at(-1)).toBe('live')

    // client-node emits "connect" when it begins a (re)connect, before the list/watch succeeds.
    for (let attempt = 1; attempt <= 5; attempt++) {
      informer.emit('error', networkError)
      expect(statuses.at(-1)).toBe('reconnecting')
      await vi.advanceTimersByTimeAsync(30_000)
      informer.emit('connect')
      // Still a retry, not live: the screen keeps polling meanwhile.
      expect(statuses.at(-1)).toBe('reconnecting')
    }
    informer.emit('error', networkError)
    expect(statuses.at(-1)).toBe('fallback-polling')
  })

  it('goes live again once a reconnect has held', async () => {
    const { informer, statuses } = await startWatch('s1')
    informer.emit('connect')
    informer.emit('error', networkError)
    await vi.advanceTimersByTimeAsync(1_000)
    informer.emit('connect')
    expect(statuses.at(-1)).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(statuses.at(-1)).toBe('live')
  })

  it('keeps retrying when restarting the informer itself fails', async () => {
    const { informer, statuses } = await startWatch('s1')
    informer.emit('connect')
    informer.start.mockRejectedValueOnce(new Error('exec plugin failed'))
    informer.emit('error', networkError)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(informer.start).toHaveBeenCalledTimes(2)
    expect(statuses.at(-1)).not.toBe('error')
    await vi.advanceTimersByTimeAsync(2_000)
    expect(informer.start).toHaveBeenCalledTimes(3)
  })

  it('keeps trying to restore the live watch after falling back to polling', async () => {
    const { informer, statuses } = await startWatch('s1')
    informer.emit('connect')
    for (let attempt = 0; attempt < 5; attempt++) {
      informer.emit('error', networkError)
      await vi.advanceTimersByTimeAsync(30_000)
    }
    informer.emit('error', networkError)
    expect(statuses.at(-1)).toBe('fallback-polling')
    const calls = informer.start.mock.calls.length
    await vi.advanceTimersByTimeAsync(30_000)
    expect(informer.start.mock.calls.length).toBeGreaterThan(calls)
  })

  it('stays on polling for errors a retry cannot fix', async () => {
    const { informer, statuses } = await startWatch('s1')
    informer.emit('connect')
    informer.emit('error', Object.assign(new Error('Forbidden'), { statusCode: 403 }))
    expect(statuses.at(-1)).toBe('fallback-polling')
    const calls = informer.start.mock.calls.length
    await vi.advanceTimersByTimeAsync(120_000)
    expect(informer.start.mock.calls.length).toBe(calls)
  })
})
