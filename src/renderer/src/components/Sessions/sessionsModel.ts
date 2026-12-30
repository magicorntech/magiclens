import type { TFunction } from 'i18next'
import type { ShellSessionRecord } from '@shared/types/shellSession'

export type SessionFilter = 'running' | 'ended' | 'all'

/** Reasons the main process records, and the text shown for each. Anything else is an error message. */
const REASON_KEYS: Record<string, string> = {
  Closed: 'sessions.reason.closed',
  'Window closed': 'sessions.reason.windowClosed',
  'Cluster disconnected': 'sessions.reason.disconnected',
  'Idle for 30 minutes': 'sessions.reason.idle',
  'MagicLens quit': 'sessions.reason.appQuit',
  'MagicLens closed': 'sessions.reason.appQuit'
}

export function describeEndReason(reason: string | undefined, t: TFunction): string {
  if (!reason) return t('sessions.reason.ended')
  const exited = /^Exited with code (-?\d+)$/.exec(reason)
  if (exited) return t('sessions.reason.exited', { code: exited[1] })
  const key = REASON_KEYS[reason]
  return key ? t(key) : reason
}

/** `45s`, `4m 10s`, `2h 5m`, `3d 4h`: two units at most. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(total / 86_400)
  const hours = Math.floor((total % 86_400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

/** How long a session ran; null when it ended without its end time being known. */
export function sessionDuration(record: ShellSessionRecord, now: number): number | null {
  const started = Date.parse(record.startedAt)
  if (Number.isNaN(started)) return null
  if (record.status === 'running') return now - started
  const ended = record.endedAt === undefined ? NaN : Date.parse(record.endedAt)
  return Number.isNaN(ended) ? null : ended - started
}

/** Where a session runs: the pod and container, or the node. A terminal runs on this computer. */
export function sessionTarget(record: ShellSessionRecord): string {
  if (record.kind === 'pod-exec') {
    return [record.namespace, record.podName].filter(Boolean).join('/') +
      (record.containerName ? ` · ${record.containerName}` : '')
  }
  if (record.kind === 'node-exec') return record.nodeName ?? ''
  return ''
}

export interface SessionQuery {
  filter: SessionFilter
  /** Only this cluster's sessions; null lists every cluster's. */
  clusterId: string | null
  search: string
}

export function filterSessions(records: readonly ShellSessionRecord[], query: SessionQuery): ShellSessionRecord[] {
  const needle = query.search.trim().toLowerCase()
  return records.filter((record) => {
    if (query.filter !== 'all' && record.status !== query.filter) return false
    if (query.clusterId && record.clusterId !== query.clusterId) return false
    if (!needle) return true
    return [record.title, record.clusterName, record.contextName, sessionTarget(record)]
      .some((text) => text.toLowerCase().includes(needle))
  })
}

const claimedExec = new Map<string, string>()

export interface ExecTarget {
  clusterId: string
  namespace: string
  podName: string
  containerName: string
}

/**
 * The session id an Exec tab should show: the shell already running in that container, else a new
 * one. `fresh` asks for a new shell whatever is running.
 */
export function execSessionFor(target: ExecTarget, records: readonly ShellSessionRecord[], fresh = false): string {
  const key = [target.clusterId, target.namespace, target.podName, target.containerName].join('\u0000')
  if (!fresh) {
    const running = findRunningExec(records, target)
    if (running) {
      claimedExec.set(key, running.id)
      return running.id
    }
    // Asked for a moment ago and not recorded yet: the same shell, not a second one.
    const mine = claimedExec.get(key)
    if (mine && !records.some((record) => record.id === mine)) return mine
  }
  const id = `exec-${Date.now()}-${Math.random().toString(36).slice(2)}`
  claimedExec.set(key, id)
  return id
}

export function countRunning(records: readonly ShellSessionRecord[]): number {
  return records.reduce((count, record) => count + (record.status === 'running' ? 1 : 0), 0)
}

/** The running exec session of a container, so opening its Exec tab again joins it. */
export function findRunningExec(
  records: readonly ShellSessionRecord[],
  target: ExecTarget
): ShellSessionRecord | undefined {
  return records.find(
    (record) =>
      record.kind === 'pod-exec' &&
      record.status === 'running' &&
      record.clusterId === target.clusterId &&
      record.namespace === target.namespace &&
      record.podName === target.podName &&
      record.containerName === target.containerName
  )
}
