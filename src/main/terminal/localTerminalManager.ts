import os from 'node:os'
import type { WebContents } from 'electron'
import { unlinkSync } from 'node:fs'
import type * as pty from 'node-pty'
import { IPC } from '@shared/ipc-contract'
import type { TerminalStartResponse } from '@shared/types/terminal'
import { attachInfo, endedSession, sendSessionData, shellSessions } from '../sessions/shellSessions'

interface Session {
  proc: pty.IPty
  /** The view drawing this terminal now; it changes when another view joins the session. */
  sender: WebContents
  tempPaths?: string[]
}

export interface StartTerminal {
  sessionId: string
  cols: number
  rows: number
  sender: WebContents
  cwd?: string
  env?: Record<string, string>
  tempPaths?: string[]
  /** Runs once, when a new shell is about to be spawned (not when an existing one is joined). */
  onSpawn?: () => void
}

function defaultShell(): string {
  if (process.platform === 'win32') {
    return process.env['COMSPEC'] || 'powershell.exe'
  }
  return process.env['SHELL'] || '/bin/zsh'
}

/**
 * `node-pty` ships prebuilt native binaries per-arch. If a bad build/install ever ends up with
 * a mismatched one (e.g. an x64 binary under an arm64 Electron process), `require`-ing it throws
 * immediately. Previously that happened as a top-level `import` evaluated while registering IPC
 * handlers at startup — before the main window existed — so the failure had nowhere to go and
 * could take the whole app down before the user ever saw a window. Loading it lazily, only when
 * a terminal is actually opened, means a broken native binary degrades to "the terminal doesn't
 * work" instead of "the app doesn't start".
 */
let ptyModulePromise: Promise<typeof pty> | undefined
function loadPty(): Promise<typeof pty> {
  if (!ptyModulePromise) ptyModulePromise = import('node-pty')
  return ptyModulePromise
}

function cleanupTempPaths(tempPaths: string[] | undefined): void {
  for (const p of tempPaths ?? []) {
    try {
      unlinkSync(p)
    } catch {
      // ignore
    }
  }
}

class LocalTerminalManager {
  private sessions = new Map<string, Session>()
  /** Shells being spawned: a second start for the same id waits and joins instead of spawning twice. */
  private starting = new Map<string, Promise<TerminalStartResponse>>()
  /** Ids stopped while their shell was still being spawned. */
  private cancelled = new Set<string>()

  /**
   * Start a terminal, or join the one already running under this id. A view that mounts again
   * (another cluster was shown in between, the panel moved, the window reloaded) gets the output
   * so far and carries on; the shell and whatever runs in it are left alone.
   */
  async start(request: StartTerminal): Promise<TerminalStartResponse> {
    const { sessionId, sender, cols, rows } = request
    await this.starting.get(sessionId)?.catch(() => undefined)

    const live = this.sessions.get(sessionId)
    if (live) {
      cleanupTempPaths(request.tempPaths?.filter((p) => !live.tempPaths?.includes(p)))
      live.sender = sender
      this.resize(sessionId, cols, rows)
      return { ok: true, ...attachInfo(sessionId, true) }
    }
    const past = endedSession(sessionId)
    if (past) {
      cleanupTempPaths(request.tempPaths)
      return { ok: true, ...past }
    }

    const spawning = this.spawn(request)
    this.starting.set(sessionId, spawning)
    try {
      return await spawning
    } finally {
      this.starting.delete(sessionId)
    }
  }

  private async spawn(request: StartTerminal): Promise<TerminalStartResponse> {
    const { sessionId, cols, rows, sender, cwd, env, tempPaths } = request
    try {
      const pty = await loadPty()
      if (this.cancelled.delete(sessionId)) {
        cleanupTempPaths(tempPaths)
        return { ok: false, error: 'Closed before it started' }
      }
      const proc = pty.spawn(defaultShell(), [], {
        name: 'xterm-256color',
        cols,
        rows,
        cwd: cwd || os.homedir(),
        env: { ...(process.env as Record<string, string>), ...(env ?? {}) }
      })
      request.onSpawn?.()

      const session: Session = { proc, sender, tempPaths }
      proc.onData((chunk) => sendSessionData(session.sender, IPC.TERMINAL_DATA, { sessionId, chunk }))
      proc.onExit(({ exitCode }) => {
        // Only the live shell of this id reports an exit: one that was stopped is already recorded.
        if (this.sessions.get(sessionId) !== session) return
        this.sessions.delete(sessionId)
        cleanupTempPaths(tempPaths)
        shellSessions.end(sessionId, { reason: `Exited with code ${exitCode}`, exitCode })
        if (!session.sender.isDestroyed()) session.sender.send(IPC.TERMINAL_EXIT, { sessionId, exitCode })
      })

      this.sessions.set(sessionId, session)
      return { ok: true, ...attachInfo(sessionId, false) }
    } catch (err) {
      cleanupTempPaths(tempPaths)
      const error = err instanceof Error ? err.message : String(err)
      shellSessions.end(sessionId, { reason: error })
      return { ok: false, error }
    }
  }

  input(sessionId: string, data: string): void {
    this.sessions.get(sessionId)?.proc.write(data)
  }

  resize(sessionId: string, cols: number, rows: number): void {
    try {
      this.sessions.get(sessionId)?.proc.resize(cols, rows)
    } catch {
      // Ignore races where the pty already exited but the renderer hasn't caught up yet.
    }
  }

  /** `notify` tells the view, for a stop that did not come from it (the sessions list). */
  stop(sessionId: string, reason = 'Closed', notify = false): void {
    if (this.starting.has(sessionId)) this.cancelled.add(sessionId)
    const session = this.sessions.get(sessionId)
    if (!session) return
    this.end(sessionId, session, reason)
    if (notify && !session.sender.isDestroyed()) {
      session.sender.send(IPC.TERMINAL_EXIT, { sessionId, exitCode: 0, reason })
    }
  }

  /** The window went away: nothing is left to draw these, so they end. */
  stopAllForSender(senderId: number, reason = 'Window closed'): void {
    for (const [sessionId, session] of this.sessions) {
      if (session.sender.id === senderId) this.end(sessionId, session, reason)
    }
  }

  private end(sessionId: string, session: Session, reason: string): void {
    this.sessions.delete(sessionId)
    try {
      session.proc.kill()
    } catch {
      // Already dead.
    }
    // The kubeconfig written for this shell holds credentials: it goes with the shell.
    cleanupTempPaths(session.tempPaths)
    shellSessions.end(sessionId, { reason })
  }
}

export const localTerminalManager = new LocalTerminalManager()
