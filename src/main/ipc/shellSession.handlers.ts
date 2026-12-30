import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-contract'
import type {
  ShellSessionListResponse,
  ShellSessionLogResponse,
  ShellSessionRequest
} from '@shared/types/shellSession'
import { stopDemoExec } from '../k8s/demoExecShell'
import { podExecManager } from '../k8s/podExecManager'
import { shellSessions } from '../sessions/shellSessions'
import { localTerminalManager } from '../terminal/localTerminalManager'

/** End a session of any kind from the sessions list. */
function endShellSession(sessionId: string): void {
  const record = shellSessions.get(sessionId)
  if (!record || record.status !== 'running') return
  if (record.kind === 'terminal') localTerminalManager.stop(sessionId, 'Closed', true)
  else {
    stopDemoExec(sessionId, 'Closed', true)
    // A node shell rides on the pod exec manager, which also removes its debug pod.
    podExecManager.stop(sessionId, 'Closed', true)
  }
  // Nothing owned it any more (its process went without saying so): close the record anyway.
  shellSessions.end(sessionId, { reason: 'Closed' })
}

export function registerShellSessionHandlers(): void {
  ipcMain.handle(IPC.SHELL_SESSION_LIST, (): ShellSessionListResponse => ({ sessions: shellSessions.list() }))

  ipcMain.handle(IPC.SHELL_SESSION_LOG, (_e, req: ShellSessionRequest): ShellSessionLogResponse => {
    const snapshot = shellSessions.read(req.sessionId)
    return snapshot ? { ok: true, ...snapshot } : { ok: false, error: 'This session is no longer recorded' }
  })

  ipcMain.handle(IPC.SHELL_SESSION_END, (_e, req: ShellSessionRequest) => {
    endShellSession(req.sessionId)
    return { ok: true as const }
  })

  ipcMain.handle(IPC.SHELL_SESSION_REMOVE, (_e, req: ShellSessionRequest) => ({
    ok: shellSessions.remove(req.sessionId)
  }))

  ipcMain.handle(IPC.SHELL_SESSION_CLEAR_ENDED, () => ({ ok: true as const, removed: shellSessions.clearEnded() }))
}
