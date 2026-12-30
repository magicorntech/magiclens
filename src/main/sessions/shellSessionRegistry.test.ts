import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShellSessionRecord } from '@shared/types/shellSession'
import { ShellSessionRegistry, type OpenShellSession } from './shellSessionRegistry'

const terminal = (id: string, extra: Partial<OpenShellSession> = {}): OpenShellSession => ({
  id,
  kind: 'terminal',
  clusterId: 'cluster-a',
  clusterName: 'Production',
  contextName: 'prod',
  title: 'Terminal 1',
  keepLog: true,
  ...extra
})

describe('shell session registry', () => {
  let dir: string
  let clock: number

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ml-sessions-'))
    clock = Date.parse('2026-12-01T10:00:00Z')
  })
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  const registry = (options: { outputCap?: number; onChanged?: (s: ShellSessionRecord[]) => void } = {}): ShellSessionRegistry =>
    new ShellSessionRegistry({ dir, now: () => clock, ...options })

  it('keeps the output of a running session and where it ends', () => {
    const sessions = registry()
    sessions.open(terminal('t1'))
    expect(sessions.append('t1', 'hello ')).toBe(6)
    expect(sessions.append('t1', 'world')).toBe(11)

    expect(sessions.read('t1')).toMatchObject({ output: 'hello world', seq: 11 })
    expect(sessions.isRunning('t1')).toBe(true)
    expect(sessions.runningCount()).toBe(1)
  })

  it('keeps only the tail of very long output, and says so', () => {
    const sessions = registry({ outputCap: 10 })
    sessions.open(terminal('t1'))
    sessions.append('t1', 'aaaaaa')
    sessions.append('t1', 'bbbbbb')
    sessions.append('t1', 'cc')

    const snapshot = sessions.read('t1')
    expect(snapshot?.output).toBe('bbbbbbcc')
    expect(snapshot?.seq).toBe(14)
    expect(snapshot?.record.truncated).toBe(true)

    sessions.append('t1', 'x'.repeat(25))
    expect(sessions.read('t1')?.output).toBe('x'.repeat(10))
  })

  it('records how a session ended and still serves its output from disk', () => {
    const sessions = registry()
    sessions.open(terminal('t1'))
    sessions.append('t1', 'kubectl get pods\r\n')
    clock += 90_000
    sessions.end('t1', { reason: 'Exited', exitCode: 0 })

    const snapshot = sessions.read('t1')
    expect(snapshot?.record).toMatchObject({
      status: 'ended',
      endReason: 'Exited',
      exitCode: 0,
      endedAt: '2026-12-01T10:01:30.000Z'
    })
    expect(snapshot?.output).toBe('kubectl get pods\r\n')
    expect(sessions.append('t1', 'late')).toBe(18)
    expect(sessions.read('t1')?.output).toBe('kubectl get pods\r\n')
  })

  it('writes records and logs readable by the owner only', () => {
    const sessions = registry()
    sessions.open(terminal('t1'))
    sessions.append('t1', 'secret-token\r\n')
    sessions.flush()

    expect(readFileSync(join(dir, 't1.log'), 'utf-8')).toBe('secret-token\r\n')
    if (process.platform !== 'win32') {
      expect(statSync(join(dir, 't1.log')).mode & 0o777).toBe(0o600)
      expect(statSync(join(dir, 'index.json')).mode & 0o777).toBe(0o600)
    }
  })

  it('never writes output to disk when history is off, and drops it with the session', () => {
    const sessions = registry()
    sessions.open(terminal('t1', { keepLog: false }))
    sessions.append('t1', 'private')
    sessions.flush()
    expect(readdirSync(dir)).toEqual(['index.json'])

    sessions.end('t1', { reason: 'Closed' })
    expect(sessions.read('t1')?.output).toBe('private')

    const reopened = registry()
    reopened.load()
    expect(reopened.read('t1')).toMatchObject({ output: '', record: { logKept: false } })
  })

  it('comes back after a restart, with sessions that were running marked as ended', () => {
    const first = registry()
    first.open(terminal('t1'))
    first.append('t1', 'still running')
    first.open(terminal('t2', { title: 'Terminal 2' }))
    first.end('t2', { reason: 'Exited', exitCode: 1 })
    first.flush()

    const second = registry()
    second.load()
    expect(second.list().map((record) => [record.id, record.status, record.endReason])).toEqual([
      ['t1', 'ended', 'MagicLens closed'],
      ['t2', 'ended', 'Exited']
    ])
    expect(second.read('t1')?.output).toBe('still running')
    expect(second.runningCount()).toBe(0)
  })

  it('removes an ended session with its log, but not a running one', () => {
    const sessions = registry()
    sessions.open(terminal('t1'))
    sessions.append('t1', 'x')
    expect(sessions.remove('t1')).toBe(false)

    sessions.end('t1', { reason: 'Closed' })
    expect(readdirSync(dir)).toContain('t1.log')
    expect(sessions.remove('t1')).toBe(true)
    expect(sessions.read('t1')).toBeNull()
    expect(readdirSync(dir)).not.toContain('t1.log')
  })

  it('clears every ended session and keeps the running ones', () => {
    const sessions = registry()
    sessions.open(terminal('t1'))
    sessions.open(terminal('t2'))
    sessions.open(terminal('t3'))
    sessions.end('t1', { reason: 'Closed' })
    sessions.end('t3', { reason: 'Closed' })

    expect(sessions.clearEnded()).toBe(2)
    expect(sessions.list().map((record) => record.id)).toEqual(['t2'])
  })

  it('forgets sessions that ended more than thirty days ago, and their stray logs', () => {
    const first = registry()
    first.open(terminal('old'))
    first.append('old', 'old output')
    first.end('old', { reason: 'Closed' })
    first.flush()
    writeFileSync(join(dir, 'stray.log'), 'left behind')

    clock += 31 * 24 * 60 * 60 * 1000
    const second = registry()
    second.load()
    expect(second.list()).toEqual([])
    expect(readdirSync(dir)).toEqual(['index.json'])
  })

  it('keeps a session id from naming a file outside its folder', () => {
    const sessions = registry()
    sessions.open(terminal('../../escape'))
    sessions.append('../../escape', 'x')
    sessions.flush()
    expect(readdirSync(dir).sort()).toEqual(['.._.._escape.log', 'index.json'])
  })

  it('tells listeners when sessions open and end, newest first', () => {
    const onChanged = vi.fn()
    const sessions = registry({ onChanged })
    sessions.open(terminal('t1'))
    clock += 1_000
    sessions.open(terminal('t2'))
    sessions.end('t1', { reason: 'Closed' })

    expect(onChanged).toHaveBeenCalledTimes(3)
    expect(onChanged.mock.lastCall?.[0].map((record: ShellSessionRecord) => [record.id, record.status])).toEqual([
      ['t2', 'running'],
      ['t1', 'ended']
    ])
  })

  it('ends everything on quit', () => {
    const sessions = registry()
    sessions.open(terminal('t1'))
    sessions.open(terminal('t2'))
    sessions.endAll('MagicLens quit')
    expect(sessions.list().every((record) => record.status === 'ended' && record.endReason === 'MagicLens quit')).toBe(true)
    expect(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf-8')).sessions).toHaveLength(2)
  })
})
