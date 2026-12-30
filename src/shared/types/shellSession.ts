/**
 * A shell the app runs for the user: a local terminal scoped to a cluster, or an exec into a pod
 * or onto a node. The main process owns it, so it outlives the view that opened it, and keeps a
 * record (and the tail of its output) after it ends.
 */
export type ShellSessionKind = 'terminal' | 'pod-exec' | 'node-exec'
export type ShellSessionStatus = 'running' | 'ended'

export interface ShellSessionRecord {
  id: string
  kind: ShellSessionKind
  clusterId: string
  /** Name and kube context when the session started; the cluster may be renamed or removed later. */
  clusterName: string
  contextName: string
  title: string
  namespace?: string
  podName?: string
  containerName?: string
  nodeName?: string
  startedAt: string
  endedAt?: string
  status: ShellSessionStatus
  /** Why it ended, in plain words. */
  endReason?: string
  /** Process exit code, for a terminal that exited on its own. */
  exitCode?: number | null
  /** Characters of output written in all. */
  outputSize: number
  /** True once the start of the output was dropped to stay inside the size cap. */
  truncated: boolean
  /** False when the cluster's terminal settings ask not to keep history: the output goes with the session. */
  logKept: boolean
}

/** What a view needs to draw a session it joins late: everything written so far, and where that ends. */
export interface ShellSessionAttach {
  /** True when the session already existed and this call only joined it. */
  attached: boolean
  output: string
  /** Position in the output stream after `output`; data events at or below it are already included. */
  seq: number
  /** Set when the session is over: nothing more will arrive. */
  ended?: { reason: string; exitCode?: number | null }
}

export interface ShellSessionRequest {
  sessionId: string
}

export type ShellSessionLogResponse =
  | { ok: true; record: ShellSessionRecord; output: string; seq: number }
  | { ok: false; error: string }

export interface ShellSessionListResponse {
  sessions: ShellSessionRecord[]
}
