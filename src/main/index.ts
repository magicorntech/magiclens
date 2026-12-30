import { isDemoMode } from './demoUserData'
import { join } from 'node:path'
import { app, BrowserWindow, crashReporter, powerMonitor } from 'electron'
import { applyChromiumPerformanceFlags } from './chromiumPerf'
import { registerIpcHandlers } from './ipc/register'
import { initShellSessions, shellSessions } from './sessions/shellSessions'
import { applyDemoCaptureSwitches, scheduleDemoScreenshots } from './demoScreenshots'
import { seedDemoNotes } from './notes/demoNotes'
import { seedDemoWorkspace } from './k8s/demoMode'
import { installSparksMediaProtocol, registerSparksMediaScheme } from './notes/mediaProtocol'
import { startNotesReminderScheduler } from './notes/reminderScheduler'
import { installApplicationMenu, installReloadConfirm } from './reloadConfirm'
import { initAutoUpdater, onSystemResumeForUpdates, setAutoInstallGuard } from './update/autoUpdateService'
import { installPowerResumeNotifier } from './powerResume'
import { installAppProcessDiagnostics } from './diagnostics/installHangCrashDiagnostics'
import { installCrashLogging } from './util/crashLog'
import { fixShellPath } from './util/fixShellPath'
import { createMainWindow } from './window'
import { syncMenuBarWidget } from './menuBarWidget'
import { installMediaPermissions } from './mediaPermissions'
import { installDevToolsLock, lockPackagedDevToolsSwitches } from './devtoolsLock'
import { installNavigationGuard } from './security/navigationGuard'

// As early as possible — before any other module has a chance to throw.
installCrashLogging()

// Local-only crash dumps (never uploaded — no submitURL) so GPU/renderer crashes that used to
// leave zero trace can actually be inspected (see app.getPath('crashDumps')).
crashReporter.start({ uploadToServer: false, compress: true })

// Must run before ready — Chromium ignores most switches after initialization.
lockPackagedDevToolsSwitches()
applyChromiumPerformanceFlags()
applyDemoCaptureSwitches()
registerSparksMediaScheme()

// In dev, Electron doesn't reliably pick up package.json's `name`, so the app menu, Dock,
// and system notifications fall back to "Electron" until this is set explicitly. Packaged
// builds get the right name from electron-builder's productName regardless, but setting it
// here too keeps dev and packaged behavior identical instead of relying on that distinction.
app.setName('MagicLens')

app.whenReady().then(() => {
  // Before the first window: every web contents created from here on is guarded.
  installNavigationGuard()
  installDevToolsLock()
  fixShellPath()
  seedDemoWorkspace()
  installSparksMediaProtocol()
  installApplicationMenu()

  if (process.platform === 'darwin' && !app.isPackaged) {
    app.dock?.setIcon(join(__dirname, '../../resources/icon.png'))
  }

  initShellSessions()
  // A downloaded update waits while a terminal or shell is running: restarting would kill it.
  setAutoInstallGuard(() => shellSessions.runningCount() > 0)
  registerIpcHandlers()
  installMediaPermissions()
  const window = createMainWindow()
  seedDemoNotes()
  scheduleDemoScreenshots(window)
  installReloadConfirm(window)
  if (!isDemoMode()) initAutoUpdater()
  installPowerResumeNotifier(() => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null)
  installAppProcessDiagnostics(
    () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null
  )
  powerMonitor.on('resume', () => {
    if (!isDemoMode()) onSystemResumeForUpdates()
  })
  startNotesReminderScheduler()
  syncMenuBarWidget()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const next = createMainWindow()
      installReloadConfirm(next)
    }
  })
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
