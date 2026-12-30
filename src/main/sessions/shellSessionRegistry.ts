import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ShellSessionKind, ShellSessionRecord } from '@shared/types/shellSession'

/** Output kept per session: the tail, so a long-running shell cannot grow without bound. */
export const SESSION_OUTPUT_CAP = 1_000_000
const MAX_RECORDS = 200
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
const LOG_FLUSH_MS = 3_000
const INDEX_FLUSH_MS = 400
/** Ended sessions whose output is still in memory because it is not written to disk. */
const MAX_UNSAVED_LOGS = 12

export interface OpenShellSession {
  id: string
  kind: ShellSessionKind
  clusterId: string
  clusterName: string
  contextName: string
  title: string
  namespace?: string
  podName?: string
  containerName?: string
  nodeName?: string
  /** Write the output to disk so it can be read after the app restarts. */
  keepLog: boolean
}

export interface ShellSessionSnapshot {
  record: ShellSessionRecord
  output: string
  seq: number
}

interface Buffer {
  chunks: string[]
  size: number
  dirty: boolean
}

interface RegistryOptions {
  /** Where records and logs live; null keeps everything in memory (tests, or before the app is ready). */
  dir: string | null
  now?: () => number
  onChanged?: (sessions: ShellSessionRecord[]) => void
  outputCap?: number
}

/**
 * Every shell session the app has run: the running ones with the tail of their output, and a
 * record of the past ones. Sessions live here instead of in a view, so switching cluster, leaving
 * a tab or reloading the window does not end them, and their output can be read afterwards.
 */
export class ShellSessionRegistry {
  private records = new Map<string, ShellSessionRecord>()
  private buffers = new Map<string, Buffer>()
  private dir: string | null
  private readonly now: () => number
  private readonly onChanged?: (sessions: ShellSessionRecord[]) => void
  private readonly outputCap: number
  private logTimer: ReturnType<typeof setTimeout> | null = null
  private indexTimer: ReturnType<typeof setTimeout> | null = null

  constructor(options: RegistryOptions) {
    this.dir = options.dir
    this.now = options.now ?? Date.now
    this.onChanged = options.onChanged
    this.outputCap = options.outputCap ?? SESSION_OUTPUT_CAP
  }

  /** Read what an earlier run left. A session still marked running then did not end cleanly. */
  load(dir: string | null = this.dir): void {
    this.dir = dir
    if (!dir) return
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      const raw = JSON.parse(readFileSync(this.indexPath(), 'utf-8')) as { sessions?: unknown }
      for (const entry of Array.isArray(raw.sessions) ? raw.sessions : []) {
        const record = entry as ShellSessionRecord
        if (!record || typeof record.id !== 'string' || typeof record.startedAt !== 'string') continue
        this.records.set(
          record.id,
          // When it stopped is not known, so no end time is made up.
          record.status === 'running' ? { ...record, status: 'ended', endReason: 'MagicLens closed' } : record
        )
      }
    } catch {
      // No index yet, or an unreadable one: start empty and let the next write replace it.
    }
    this.prune()
    this.removeOrphanLogs()
    this.writeIndex()
  }

  open(session: OpenShellSession): ShellSessionRecord {
    const { keepLog, ...meta } = session
    const record: ShellSessionRecord = {
      ...meta,
      startedAt: new Date(this.now()).toISOString(),
      status: 'running',
      outputSize: 0,
      truncated: false,
      logKept: keepLog
    }
    this.records.set(record.id, record)
    this.buffers.set(record.id, { chunks: [], size: 0, dirty: false })
    this.prune()
    this.changed()
    return record
  }

  /** Add output; returns the stream position after it, or undefined for an unknown or ended session. */
  append(id: string, chunk: string): number | undefined {
    const record = this.records.get(id)
    const buffer = this.buffers.get(id)
    if (!record || !buffer || record.status !== 'running' || chunk === '') return record?.outputSize
    buffer.chunks.push(chunk)
    buffer.size += chunk.length
    buffer.dirty = true
    record.outputSize += chunk.length
    while (buffer.size > this.outputCap && buffer.chunks.length > 1) {
      buffer.size -= (buffer.chunks.shift() as string).length
      record.truncated = true
    }
    if (buffer.size > this.outputCap) {
      const only = buffer.chunks[0]
      buffer.chunks[0] = only.slice(only.length - this.outputCap)
      buffer.size = this.outputCap
      record.truncated = true
    }
    this.scheduleLogFlush()
    return record.outputSize
  }

  end(id: string, outcome: { reason: string; exitCode?: number | null }): void {
    const record = this.records.get(id)
    if (!record || record.status !== 'running') return
    record.status = 'ended'
    record.endedAt = new Date(this.now()).toISOString()
    record.endReason = outcome.reason
    if (outcome.exitCode !== undefined) record.exitCode = outcome.exitCode
    if (record.logKept && this.dir) {
      this.writeLog(id)
      // The file is the copy from here on; a view that asks again reads it back.
      this.buffers.delete(id)
    } else {
      this.dropOldUnsavedLogs()
    }
    this.changed()
  }

  /** End everything still running (the app is quitting) and write it all out. */
  endAll(reason: string): void {
    for (const record of this.records.values()) {
      if (record.status === 'running') this.end(record.id, { reason })
    }
    this.flush()
  }

  isRunning(id: string): boolean {
    return this.records.get(id)?.status === 'running'
  }

  get(id: string): ShellSessionRecord | undefined {
    const record = this.records.get(id)
    return record ? { ...record } : undefined
  }

  runningCount(): number {
    let count = 0
    for (const record of this.records.values()) if (record.status === 'running') count += 1
    return count
  }

  /** Newest first. */
  list(): ShellSessionRecord[] {
    return [...this.records.values()]
      .map((record) => ({ ...record }))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  }

  read(id: string): ShellSessionSnapshot | null {
    const record = this.records.get(id)
    if (!record) return null
    const buffer = this.buffers.get(id)
    let output = buffer ? buffer.chunks.join('') : ''
    if (!buffer && record.logKept && this.dir) {
      try {
        output = readFileSync(this.logPath(id), 'utf-8')
      } catch {
        output = ''
      }
    }
    return { record: { ...record }, output, seq: record.outputSize }
  }

  /** Forget an ended session and its output. A running one has to be ended first. */
  remove(id: string): boolean {
    const record = this.records.get(id)
    if (!record || record.status === 'running') return false
    this.forget(id)
    this.changed()
    return true
  }

  clearEnded(): number {
    const ended = [...this.records.values()].filter((record) => record.status === 'ended')
    for (const record of ended) this.forget(record.id)
    if (ended.length > 0) this.changed()
    return ended.length
  }

  flush(): void {
    if (this.logTimer) clearTimeout(this.logTimer)
    if (this.indexTimer) clearTimeout(this.indexTimer)
    this.logTimer = null
    this.indexTimer = null
    for (const [id, buffer] of this.buffers) if (buffer.dirty) this.writeLog(id)
    this.writeIndex()
  }

  private forget(id: string): void {
    this.records.delete(id)
    this.buffers.delete(id)
    if (!this.dir) return
    try {
      unlinkSync(this.logPath(id))
    } catch {
      // No log on disk for this one.
    }
  }

  private prune(): void {
    const cutoff = this.now() - MAX_AGE_MS
    const ended = [...this.records.values()]
      .filter((record) => record.status === 'ended')
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    const room = Math.max(0, MAX_RECORDS - (this.records.size - ended.length))
    ended.forEach((record, index) => {
      if (index >= room || Date.parse(record.endedAt ?? record.startedAt) < cutoff) this.forget(record.id)
    })
  }

  private dropOldUnsavedLogs(): void {
    const unsaved = [...this.buffers.keys()]
      .map((id) => this.records.get(id))
      .filter((record): record is ShellSessionRecord => record?.status === 'ended')
      .sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''))
    for (const record of unsaved.slice(MAX_UNSAVED_LOGS)) this.buffers.delete(record.id)
  }

  private changed(): void {
    this.scheduleIndexFlush()
    this.onChanged?.(this.list())
  }

  private scheduleLogFlush(): void {
    if (this.logTimer || !this.dir) return
    this.logTimer = setTimeout(() => {
      this.logTimer = null
      for (const [id, buffer] of this.buffers) if (buffer.dirty) this.writeLog(id)
      // Output moved on, so the sizes in the index did too.
      this.writeIndex()
    }, LOG_FLUSH_MS)
    this.logTimer.unref?.()
  }

  private scheduleIndexFlush(): void {
    if (this.indexTimer || !this.dir) return
    this.indexTimer = setTimeout(() => {
      this.indexTimer = null
      this.writeIndex()
    }, INDEX_FLUSH_MS)
    this.indexTimer.unref?.()
  }

  private indexPath(): string {
    return join(this.dir as string, 'index.json')
  }

  private logPath(id: string): string {
    // Ids come from the renderer; keep them from naming anything outside the folder.
    return join(this.dir as string, `${id.replace(/[^A-Za-z0-9._-]/g, '_')}.log`)
  }

  /** Output can hold anything the user printed, secrets included: readable by the owner only. */
  private writePrivate(path: string, content: string): void {
    const existed = existsSync(path)
    writeFileSync(path, content, { encoding: 'utf-8', mode: 0o600 })
    if (existed) {
      try {
        chmodSync(path, 0o600)
      } catch {
        // Not every filesystem has modes.
      }
    }
  }

  private writeLog(id: string): void {
    const buffer = this.buffers.get(id)
    const record = this.records.get(id)
    if (!buffer || !record) return
    buffer.dirty = false
    if (!this.dir || !record.logKept) return
    try {
      this.writePrivate(this.logPath(id), buffer.chunks.join(''))
    } catch (err) {
      console.warn('[sessions] could not write a session log:', err instanceof Error ? err.message : err)
    }
  }

  private writeIndex(): void {
    if (!this.dir) return
    try {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 })
      this.writePrivate(this.indexPath(), JSON.stringify({ version: 1, sessions: this.list() }))
    } catch (err) {
      console.warn('[sessions] could not write the session index:', err instanceof Error ? err.message : err)
    }
  }

  private removeOrphanLogs(): void {
    if (!this.dir) return
    try {
      const known = new Set([...this.records.keys()].map((id) => this.logPath(id)))
      for (const name of readdirSync(this.dir)) {
        const path = join(this.dir, name)
        if (name.endsWith('.log') && !known.has(path)) unlinkSync(path)
      }
    } catch {
      // Best effort: a stray log is only wasted space.
    }
  }
}
