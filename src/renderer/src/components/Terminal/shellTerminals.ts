import { Terminal, type ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import type { ShellSessionAttach, ShellSessionKind } from '@shared/types/shellSession'
import i18n from '../../i18n'
import { describeEndReason } from '../Sessions/sessionsModel'

export type ShellViewStatus = 'connecting' | 'connected' | 'ended'

export interface ShellTerminalSpec {
  sessionId: string
  kind: ShellSessionKind
  /** Start the session, or join it when it already runs. Rejects when it cannot start. */
  start: (cols: number, rows: number) => Promise<ShellSessionAttach | null>
}

interface ShellChannel {
  onData: (cb: (payload: { sessionId: string; chunk: string; seq?: number }) => void) => () => void
  onExit: (cb: (payload: { sessionId: string; reason?: string; exitCode?: number }) => void) => () => void
  input: (req: { sessionId: string; data: string }) => Promise<unknown>
  resize: (req: { sessionId: string; cols: number; rows: number }) => Promise<unknown>
  stop: (req: { sessionId: string }) => Promise<unknown>
}

export function shellChannel(kind: ShellSessionKind): ShellChannel {
  if (kind === 'terminal') return window.api.terminal
  return kind === 'pod-exec' ? window.api.pod.exec : window.api.node.exec
}

function endText(end: { reason?: string; exitCode?: number | null }): string {
  const reason = end.reason ?? (typeof end.exitCode === 'number' ? `Exited with code ${end.exitCode}` : undefined)
  return describeEndReason(reason, i18n.t.bind(i18n))
}

/**
 * One terminal on screen and the session behind it. It outlives the view that shows it: leaving a
 * cluster or a tab only takes it off the page, so its screen, scrollback and whatever runs in it are
 * there when the view comes back. Output keeps arriving while it is off the page.
 */
export class ShellTerminal {
  readonly term: Terminal
  readonly holder = document.createElement('div')
  status: ShellViewStatus = 'connecting'
  /** Set while a view that does not keep its session has left; cleared if one comes back at once. */
  releaseTimer: ReturnType<typeof setTimeout> | null = null
  private readonly fitAddon = new FitAddon()
  private opened = false
  private disposed = false
  /** Output that arrived before the start call answered; null once it has been drawn. */
  private early: { chunk: string; seq?: number }[] | null = []
  private earlyEnd: string | null = null
  private readonly listeners = new Set<() => void>()

  constructor(
    readonly spec: ShellTerminalSpec,
    theme: ITheme
  ) {
    this.holder.className = 'ml-shell-term'
    this.term = new Terminal({
      convertEol: true,
      fontSize: 13,
      fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
      theme,
      cursorBlink: true
    })
    this.term.loadAddon(this.fitAddon)
    const channel = shellChannel(spec.kind)
    this.term.onData((data) => {
      if (this.status !== 'ended') void channel.input({ sessionId: spec.sessionId, data })
    })
    this.term.onResize(({ cols, rows }) => {
      if (this.status !== 'ended') void channel.resize({ sessionId: spec.sessionId, cols, rows })
    })
  }

  /** Put the terminal on the page. The session starts (or is joined) the first time. */
  mount(container: HTMLElement): void {
    container.appendChild(this.holder)
    if (this.opened) {
      this.fit()
      return
    }
    this.opened = true
    this.term.open(this.holder)
    this.fit()
    void this.begin()
  }

  unmount(): void {
    this.holder.remove()
  }

  fit(): void {
    if (!this.holder.isConnected) return
    try {
      this.fitAddon.fit()
    } catch {
      // The container can be zero-sized for a moment while the layout settles.
    }
  }

  focus(): void {
    this.term.focus()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  receive(chunk: string, seq?: number): void {
    if (this.early) this.early.push({ chunk, seq })
    else this.term.write(chunk)
  }

  finish(text: string, failed = false): void {
    if (this.early) {
      this.earlyEnd = text
      return
    }
    if (this.status === 'ended' || this.disposed) return
    this.term.write(`\r\n\x1b[${failed ? 31 : 33}m[${text}]\x1b[0m\r\n`)
    this.setStatus('ended')
  }

  dispose(): void {
    this.disposed = true
    if (this.releaseTimer) clearTimeout(this.releaseTimer)
    this.listeners.clear()
    this.holder.remove()
    this.term.dispose()
  }

  private async begin(): Promise<void> {
    try {
      const attach = await this.spec.start(this.term.cols, this.term.rows)
      if (this.disposed) return
      // A joined session replays what it printed so far; chunks that came in meanwhile are drawn
      // only when they are newer than that replay.
      if (attach?.output) this.term.write(attach.output)
      const seen = attach?.seq ?? 0
      for (const event of this.early ?? []) {
        if (event.seq === undefined || event.seq > seen) this.term.write(event.chunk)
      }
      this.early = null
      if (attach?.ended) this.finish(endText(attach.ended))
      else if (this.earlyEnd !== null) this.finish(this.earlyEnd)
      else this.setStatus('connected')
    } catch (err) {
      if (this.disposed) return
      this.early = null
      const message = err instanceof Error ? err.message : String(err)
      this.finish(i18n.t('sessions.startFailed', { message }), true)
    }
  }

  private setStatus(status: ShellViewStatus): void {
    this.status = status
    for (const listener of this.listeners) listener()
  }
}

const terminals = new Map<string, ShellTerminal>()
const subscribed = new Set<ShellSessionKind>()

/** One listener per kind hands each chunk to its terminal. Pod and node shells share a channel. */
function listen(kind: ShellSessionKind): void {
  if (subscribed.has(kind)) return
  subscribed.add(kind)
  const channel = shellChannel(kind)
  channel.onData((payload) => {
    const terminal = terminals.get(payload.sessionId)
    if (terminal?.spec.kind === kind) terminal.receive(payload.chunk, payload.seq)
  })
  channel.onExit((payload) => {
    const terminal = terminals.get(payload.sessionId)
    if (terminal?.spec.kind === kind) terminal.finish(endText(payload))
  })
}

/** The terminal of a session: the one already alive, or a new one. */
export function acquireShellTerminal(spec: ShellTerminalSpec, theme: ITheme): ShellTerminal {
  const existing = terminals.get(spec.sessionId)
  if (existing) {
    if (existing.releaseTimer) {
      clearTimeout(existing.releaseTimer)
      existing.releaseTimer = null
    }
    return existing
  }
  listen(spec.kind)
  const terminal = new ShellTerminal(spec, theme)
  terminals.set(spec.sessionId, terminal)
  return terminal
}

/** Drop a terminal from the page for good. Its session is not touched. */
export function disposeShellTerminal(sessionId: string): void {
  const terminal = terminals.get(sessionId)
  if (!terminal) return
  terminals.delete(sessionId)
  terminal.dispose()
}

/** End a session from its own view and drop its terminal. */
export function closeShellSession(sessionId: string, kind: ShellSessionKind): void {
  void shellChannel(kind).stop({ sessionId })
  disposeShellTerminal(sessionId)
}

/**
 * A view that does not keep its session (a node shell) left. Wait a tick before ending it, so a
 * view that unmounts and mounts again at once keeps the same shell.
 */
export function releaseShellTerminal(terminal: ShellTerminal): void {
  if (terminal.releaseTimer) clearTimeout(terminal.releaseTimer)
  terminal.releaseTimer = setTimeout(() => {
    terminal.releaseTimer = null
    if (terminals.get(terminal.spec.sessionId) !== terminal) return
    if (terminal.status === 'ended') disposeShellTerminal(terminal.spec.sessionId)
    else closeShellSession(terminal.spec.sessionId, terminal.spec.kind)
  }, 0)
}

export function newShellSessionId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`
}
