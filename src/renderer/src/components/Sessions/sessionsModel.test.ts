import { describe, expect, it } from 'vitest'
import type { TFunction } from 'i18next'
import type { ShellSessionRecord } from '@shared/types/shellSession'
import {
  countRunning,
  describeEndReason,
  execSessionFor,
  filterSessions,
  findRunningExec,
  formatDuration,
  sessionDuration,
  sessionTarget
} from './sessionsModel'

const t = ((key: string, options?: Record<string, unknown>) =>
  options ? `${key}:${JSON.stringify(options)}` : key) as unknown as TFunction

function record(patch: Partial<ShellSessionRecord>): ShellSessionRecord {
  return {
    id: 'a',
    kind: 'terminal',
    clusterId: 'c1',
    clusterName: 'prod',
    contextName: 'prod-ctx',
    title: 'Terminal 1',
    startedAt: '2026-12-30T10:00:00.000Z',
    status: 'running',
    outputSize: 0,
    truncated: false,
    logKept: true,
    ...patch
  }
}

describe('describeEndReason', () => {
  it('translates the reasons the app records and keeps error messages as they are', () => {
    expect(describeEndReason('Closed', t)).toBe('sessions.reason.closed')
    expect(describeEndReason('Idle for 30 minutes', t)).toBe('sessions.reason.idle')
    expect(describeEndReason('MagicLens closed', t)).toBe('sessions.reason.appQuit')
    expect(describeEndReason('Exited with code 130', t)).toBe('sessions.reason.exited:{"code":"130"}')
    expect(describeEndReason('pods "api" is forbidden', t)).toBe('pods "api" is forbidden')
    expect(describeEndReason(undefined, t)).toBe('sessions.reason.ended')
  })
})

describe('formatDuration', () => {
  it('shows two units at most', () => {
    expect(formatDuration(-5)).toBe('0s')
    expect(formatDuration(45_000)).toBe('45s')
    expect(formatDuration(250_000)).toBe('4m 10s')
    expect(formatDuration(7_500_000)).toBe('2h 5m')
    expect(formatDuration(273_600_000)).toBe('3d 4h')
  })
})

describe('sessionDuration', () => {
  it('counts a running session up to now and an ended one to its end', () => {
    const started = Date.parse('2026-12-30T10:00:00.000Z')
    expect(sessionDuration(record({}), started + 3_000)).toBe(3_000)
    expect(sessionDuration(record({ status: 'ended', endedAt: '2026-12-30T10:00:01.500Z' }), started + 9_000)).toBe(1_500)
  })

  it('is unknown for a session whose end was never seen', () => {
    expect(sessionDuration(record({ status: 'ended' }), 9_000)).toBeNull()
  })
})

describe('sessionTarget', () => {
  it('names the pod and container, or the node', () => {
    expect(sessionTarget(record({ kind: 'pod-exec', namespace: 'shop', podName: 'api-1', containerName: 'app' })))
      .toBe('shop/api-1 · app')
    expect(sessionTarget(record({ kind: 'node-exec', nodeName: 'node-a' }))).toBe('node-a')
    expect(sessionTarget(record({}))).toBe('')
  })
})

describe('filterSessions', () => {
  const records = [
    record({ id: 'a' }),
    record({ id: 'b', status: 'ended', endedAt: '2026-12-30T10:05:00.000Z', clusterId: 'c2', clusterName: 'staging' }),
    record({ id: 'c', kind: 'pod-exec', namespace: 'shop', podName: 'api-1', containerName: 'app', title: 'api-1 · app' })
  ]

  it('filters by state, cluster and text', () => {
    expect(filterSessions(records, { filter: 'running', clusterId: null, search: '' }).map((r) => r.id)).toEqual(['a', 'c'])
    expect(filterSessions(records, { filter: 'ended', clusterId: null, search: '' }).map((r) => r.id)).toEqual(['b'])
    expect(filterSessions(records, { filter: 'all', clusterId: 'c2', search: '' }).map((r) => r.id)).toEqual(['b'])
    expect(filterSessions(records, { filter: 'all', clusterId: null, search: ' SHOP ' }).map((r) => r.id)).toEqual(['c'])
    expect(filterSessions(records, { filter: 'all', clusterId: null, search: 'staging' }).map((r) => r.id)).toEqual(['b'])
  })

  it('counts running sessions', () => {
    expect(countRunning(records)).toBe(2)
  })
})

describe('findRunningExec', () => {
  const target = { clusterId: 'c1', namespace: 'shop', podName: 'api-1', containerName: 'app' }

  it('finds the running session of the same container only', () => {
    const running = record({ id: 'x', kind: 'pod-exec', ...target })
    const ended = record({ id: 'y', kind: 'pod-exec', ...target, status: 'ended' })
    const other = record({ id: 'z', kind: 'pod-exec', ...target, containerName: 'sidecar' })
    expect(findRunningExec([ended, other, running], target)?.id).toBe('x')
    expect(findRunningExec([ended, other], target)).toBeUndefined()
  })
})

describe('execSessionFor', () => {
  const target = { clusterId: 'c9', namespace: 'shop', podName: 'api-9', containerName: 'app' }

  it('joins the shell that runs in the container', () => {
    const running = record({ id: 'live', kind: 'pod-exec', ...target })
    expect(execSessionFor(target, [running])).toBe('live')
  })

  it('keeps one id until the new shell is recorded, then a new one once that shell is over', () => {
    const other = { ...target, podName: 'api-10' }
    const first = execSessionFor(other, [])
    expect(execSessionFor(other, [])).toBe(first)
    const ended = record({ id: first, kind: 'pod-exec', ...other, status: 'ended' })
    expect(execSessionFor(other, [ended])).not.toBe(first)
  })

  it('starts a new shell when asked to, even while one runs', () => {
    const running = record({ id: 'live', kind: 'pod-exec', ...target })
    expect(execSessionFor(target, [running], true)).not.toBe('live')
  })
})
