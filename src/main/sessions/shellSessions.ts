import { join } from 'node:path'
import { app, webContents, type WebContents } from 'electron'
import { IPC } from '@shared/ipc-contract'
import { mergeClusterSettings, type ClusterTerminalSettings } from '@shared/types/clusterSettings'
import type { ShellSessionAttach, ShellSessionKind } from '@shared/types/shellSession'
import { listClusters } from '../persistence/clusterStore'
import { ShellSessionRegistry, type OpenShellSession } from './shellSessionRegistry'

/** Every shell session of this run, and the record of past ones. */
export const shellSessions = new ShellSessionRegistry({
  dir: null,
  onChanged: (sessions) => {
    for (const contents of webContents?.getAllWebContents?.() ?? []) {
      if (contents.getType() === 'window' && !contents.isDestroyed()) {
        contents.send(IPC.SHELL_SESSION_CHANGED, { sessions })
      }
    }
  }
})

export function initShellSessions(): void {
  shellSessions.load(join(app.getPath('userData'), 'shell-sessions'))
  // Shells die with the app; say so in their records instead of leaving them "running".
  app.on('before-quit', () => shellSessions.endAll('MagicLens quit'))
}

/**
 * Send a chunk of session output to its view and keep it in the session's record. The position it
 * carries lets a view that joined late tell what it already drew from the replayed output.
 */
export function sendSessionData(
  sender: WebContents,
  channel: string,
  payload: { sessionId: string; chunk: string } & Record<string, unknown>
): void {
  const seq = shellSessions.append(payload.sessionId, payload.chunk)
  if (!sender.isDestroyed()) sender.send(channel, seq === undefined ? payload : { ...payload, seq })
}

/** What a view gets when it starts or joins a session: the output so far, and whether it is over. */
export function attachInfo(sessionId: string, attached: boolean): ShellSessionAttach {
  const snapshot = shellSessions.read(sessionId)
  if (!snapshot) return { attached, output: '', seq: 0 }
  const { record, output, seq } = snapshot
  return {
    attached,
    output,
    seq,
    ...(record.status === 'ended'
      ? { ended: { reason: record.endReason ?? 'Ended', exitCode: record.exitCode } }
      : {})
  }
}

/** A session that already ran under this id and is over: it is shown again, never started twice. */
export function endedSession(sessionId: string): ShellSessionAttach | null {
  return shellSessions.get(sessionId)?.status === 'ended' ? attachInfo(sessionId, true) : null
}

export interface ClusterShellContext {
  clusterName: string
  contextName: string
  terminal: ClusterTerminalSettings
}

/** How a cluster is named now and what its terminal settings ask for. */
export function clusterShellContext(clusterId: string): ClusterShellContext {
  const entry = listClusters().find((cluster) => cluster.id === clusterId)
  return {
    clusterName: entry?.customName || entry?.contextName || clusterId,
    contextName: entry?.contextName ?? '',
    terminal: mergeClusterSettings(entry?.settings).terminal
  }
}

export function openShellSession(
  session: Omit<OpenShellSession, 'clusterName' | 'contextName' | 'keepLog'> & { kind: ShellSessionKind }
): void {
  const context = clusterShellContext(session.clusterId)
  shellSessions.open({
    ...session,
    clusterName: context.clusterName,
    contextName: context.contextName,
    keepLog: context.terminal.keepHistory
  })
}

/** `KEY=value` lines from the cluster's terminal settings. Blank lines and `#` comments are skipped. */
export function parseExtraEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^export\s+/, '')
    if (!line || line.startsWith('#')) continue
    const at = line.indexOf('=')
    if (at <= 0) continue
    const key = line.slice(0, at).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    env[key] = line.slice(at + 1).trim().replace(/^(['"])(.*)\1$/, '$2')
  }
  return env
}
