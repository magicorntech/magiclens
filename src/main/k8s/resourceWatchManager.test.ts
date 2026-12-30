import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Handler = (arg?: unknown) => void

interface FakeInformer {
  handlers: Record<string, Handler[]>
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  emit: (event: string, arg?: unknown) => void
  /** Reads the list as client-node's start() does, then reports each object as an add. */
  list: (count: number) => Promise<void>
}

const informers: FakeInformer[] = []
/** How many objects the next informer's first start() lists; null: that start reads no list. */
let firstList: number | null = null

vi.mock('@kubernetes/client-node', () => ({
  makeInformer: (_kc: unknown, _path: string, listFn: () => Promise<unknown>) => {
    const count = firstList
    firstList = null
    const informer: FakeInformer = {
      handlers: {},
      start: vi.fn(async () => {}),
      stop: vi.fn(async () => {}),
      emit: (event, arg) => (informer.handlers[event] ?? []).forEach((h) => h(arg)),
      list: async (objects) => {
        await listFn()
        for (let index = 0; index < objects; index += 1) informer.emit('add', { id: `p${index}` })
      }
    }
    if (count !== null) informer.start.mockImplementationOnce(() => informer.list(count))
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

interface SentBatch {
  changes: { op: string; id?: string; item?: { id: string } }[]
  synced?: boolean
}

function fakeSender() {
  const statuses: string[] = []
  const batches: SentBatch[] = []
  return {
    statuses,
    batches,
    sender: {
      id: 1,
      isDestroyed: () => false,
      send: (_channel: string, payload: { status?: string } & Partial<SentBatch>) => {
        if (payload.status) statuses.push(payload.status)
        if (payload.changes) batches.push({ changes: payload.changes, synced: payload.synced })
      }
    }
  }
}

async function startWatch(sessionId: string) {
  const { sender, statuses, batches } = fakeSender()
  await resourceWatchManager.start(
    { sessionId, clusterId: 'c1', namespace: 'ALL', target: { type: 'builtin', kind: 'Pods' } } as never,
    sender as never
  )
  return { informer: informers[informers.length - 1], statuses, batches }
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

describe('resource watch first list', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    informers.length = 0
  })

  afterEach(() => {
    resourceWatchManager.stop('s1')
    firstList = null
    vi.useRealTimers()
  })

  it('says the list is complete once it was read, with the objects it held', async () => {
    firstList = 2
    const { informer, batches } = await startWatch('s1')
    await vi.advanceTimersByTimeAsync(0)
    expect(batches).toEqual([
      { changes: [{ op: 'upsert', item: { id: 'p0' } }, { op: 'upsert', item: { id: 'p1' } }], synced: true }
    ])

    // Later changes are plain batches; the list is announced once.
    informer.emit('delete', { id: 'p0' })
    await vi.advanceTimersByTimeAsync(200)
    expect(batches.at(-1)).toEqual({ changes: [{ op: 'delete', id: 'p0' }], synced: undefined })
  })

  it('announces an empty list too', async () => {
    firstList = 0
    const { batches } = await startWatch('s1')
    await vi.advanceTimersByTimeAsync(0)
    expect(batches).toEqual([{ changes: [], synced: true }])
  })

  it('sends a long list in batches and marks only the last', async () => {
    firstList = 1_700
    const { batches } = await startWatch('s1')
    await vi.advanceTimersByTimeAsync(0)
    expect(batches.map((batch) => [batch.changes.length, batch.synced])).toEqual([
      [800, undefined],
      [800, undefined],
      [100, true]
    ])
  })

  it('does not announce a list that failed, and announces it when a retry reads it', async () => {
    const { informer, batches } = await startWatch('s1')
    await vi.advanceTimersByTimeAsync(0)
    // start() resolved without a list: client-node reports the failure through 'error'.
    expect(batches).toEqual([])

    informer.start.mockImplementationOnce(() => informer.list(1))
    informer.emit('error', networkError)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(batches).toEqual([{ changes: [{ op: 'upsert', item: { id: 'p0' } }], synced: true }])
  })
})
