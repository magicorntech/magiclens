import type { ShellSessionAttach } from './shellSession'

export interface TerminalStartRequest {
  sessionId: string
  cols: number
  rows: number
  cwd?: string
  clusterId?: string
  env?: Record<string, string>
  /** The tab's name, kept in the session's record. */
  title?: string
}

/** Starting under an id that is already running joins that terminal instead of starting another. */
export type TerminalStartResponse = ({ ok: true } & ShellSessionAttach) | { ok: false; error: string }

export interface TerminalInputRequest {
  sessionId: string
  data: string
}

export interface TerminalResizeRequest {
  sessionId: string
  cols: number
  rows: number
}

export interface TerminalStopRequest {
  sessionId: string
}

export interface TerminalDataPayload {
  sessionId: string
  chunk: string
  /** Position in the session's output after this chunk. */
  seq?: number
}

export interface TerminalExitPayload {
  sessionId: string
  exitCode: number
  /** Set when the terminal was ended rather than exiting on its own. */
  reason?: string
}
