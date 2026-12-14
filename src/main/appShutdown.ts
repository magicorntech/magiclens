import { webContents } from 'electron'
import { localTerminalManager } from './terminal/localTerminalManager'
import { portForwardManager } from './k8s/portForwardManager'
import { podExecManager } from './k8s/podExecManager'
import { nodeExecManager } from './k8s/nodeExecManager'
import { podLogManager } from './k8s/podLogManager'
import { resourceWatchManager } from './k8s/resourceWatchManager'

/**
 * Stop every child process MagicLens owns (PTYs and their conpty/winpty helpers, port-forwards,
 * exec sessions, log streams, watches) *before* an installer runs.
 *
 * On Windows, electron-updater starts the NSIS installer first and quits second. The installer
 * force-kills a still-running MagicLens; orphaned helper processes (OpenConsole.exe, winpty-agent)
 * keep files in the install folder locked, the new files cannot be written, and the user
 * is left with an empty install folder — MagicLens "disappears" after the update.
 */
export async function prepareForInstallerQuit(): Promise<void> {
  const ids = webContents.getAllWebContents().map((wc) => wc.id)
  for (const id of ids) {
    for (const stop of [
      () => localTerminalManager.stopAllForSender(id),
      () => portForwardManager.stopAllForSender(id),
      () => podExecManager.stopAllForSender(id),
      () => nodeExecManager.stopAllForSender(id),
      () => podLogManager.stopAllForSender(id),
      () => resourceWatchManager.stopAllForSender(id)
    ]) {
      try {
        stop()
      } catch (err) {
        console.warn('[shutdown] stop failed:', err)
      }
    }
  }
  // Give killed PTYs a moment to release their handles.
  await new Promise((resolve) => setTimeout(resolve, 400))
}
