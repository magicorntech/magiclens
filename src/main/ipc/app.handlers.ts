import { BrowserWindow, app, ipcMain, screen, shell } from 'electron'
import { cpus, freemem, hostname, release, totalmem, type as osType } from 'node:os'
import { IPC } from '@shared/ipc-contract'
import { TITLE_BAR_HEIGHT, applyWindowGlassToMainWindows } from '../window'

const HEX_COLOR = /^#[0-9a-f]{6}$/i
import type {
  AppHostInfoResponse,
  AppInfoResponse,
  AppProcessMetricRow,
  AppProcessMetricsResponse,
  AppWriteDiagnosticsResponse,
  DisplaySettings,
  WelcomeStateResponse
} from '@shared/types/app'
import {
  getDisplaySettings,
  getHasSeenWelcome,
  getLastSeenSplashVersion,
  setDisplaySettings,
  setHasSeenWelcome,
  setLastSeenSplashVersion
} from '../persistence/appSettings'
import {
  getCrashDumpsDir,
  getLogsDir,
  writeDiagnosticsReport
} from '../diagnostics/writeDiagnosticsReport'
import {
  growMenuBarWidgetPopup,
  hideMenuBarWidgetPopup,
  openMenuBarWidgetSettings,
  setMenuBarWidgetTrayTitle,
  syncMenuBarWidget
} from '../menuBarWidget'
import { openExternalUrl } from '../security/externalLinks'
import packageJson from '../../../package.json'

function windowFromEvent(event: Electron.IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

function emitFullscreenChanged(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  win.webContents.send(IPC.APP_FULLSCREEN_CHANGED, { fullscreen: win.isFullScreen() })
}

function wireFullscreenEvents(win: BrowserWindow): void {
  win.on('enter-full-screen', () => emitFullscreenChanged(win))
  win.on('leave-full-screen', () => emitFullscreenChanged(win))
}

function collectHostInfo(): AppHostInfoResponse {
  const cpuList = cpus()
  const primary = screen.getPrimaryDisplay()
  let systemVersion: string | undefined
  try {
    systemVersion = process.getSystemVersion?.()
  } catch {
    // optional
  }

  return {
    hostname: hostname(),
    platform: process.platform,
    osType: osType(),
    osRelease: release(),
    arch: process.arch,
    cpuModel: cpuList[0]?.model?.trim() || 'Unknown CPU',
    cpuCores: cpuList.length,
    cpuSpeedMhz: cpuList[0]?.speed ?? 0,
    totalMemoryBytes: totalmem(),
    freeMemoryBytes: freemem(),
    primaryDisplayWidth: primary.size.width,
    primaryDisplayHeight: primary.size.height,
    primaryDisplayScaleFactor: primary.scaleFactor,
    electronVersion: process.versions.electron ?? '-',
    chromeVersion: process.versions.chrome ?? '-',
    nodeVersion: process.versions.node ?? '-',
    systemVersion
  }
}

function collectProcessMetrics(): AppProcessMetricsResponse {
  // First call primes Electron's CPU sampler; subsequent polls report deltas.
  const metrics = app.getAppMetrics()
  const processes: AppProcessMetricRow[] = metrics.map((m) => {
    const anyM = m as Electron.ProcessMetric & { name?: string; serviceName?: string }
    return {
      pid: m.pid,
      type: m.type,
      name: anyM.name || anyM.serviceName || m.type,
      cpuPercent: Math.round((m.cpu?.percentCPUUsage ?? 0) * 10) / 10,
      memoryBytes: (m.memory?.workingSetSize ?? 0) * 1024
    }
  })

  const totalMemoryBytes = processes.reduce((sum, p) => sum + p.memoryBytes, 0)
  const totalCpuPercent = Math.round(processes.reduce((sum, p) => sum + p.cpuPercent, 0) * 10) / 10
  const heap = process.memoryUsage()

  let systemFreeMemoryBytes: number | undefined
  let systemTotalMemoryBytes: number | undefined
  try {
    const sys = process.getSystemMemoryInfo()
    // Values are in KB.
    systemFreeMemoryBytes = sys.free * 1024
    systemTotalMemoryBytes = sys.total * 1024
  } catch {
    // unavailable on some platforms
  }

  return {
    sampledAt: Date.now(),
    processCount: processes.length,
    totalMemoryBytes,
    totalCpuPercent,
    mainHeapUsedBytes: heap.heapUsed,
    mainHeapTotalBytes: heap.heapTotal,
    systemFreeMemoryBytes,
    systemTotalMemoryBytes,
    processes: processes.sort((a, b) => b.memoryBytes - a.memoryBytes)
  }
}

export function registerAppHandlers(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    wireFullscreenEvents(win)
  }
  app.on('browser-window-created', (_event, win) => {
    wireFullscreenEvents(win)
  })

  // Prime CPU sampler so the first UI poll is meaningful.
  void app.getAppMetrics()

  ipcMain.handle(IPC.APP_GET_INFO, async (): Promise<AppInfoResponse> => ({
    version: app.getVersion(),
    buildNumber: packageJson.buildNumber ?? '-',
    electronVersion: process.versions.electron ?? '-',
    chromeVersion: process.versions.chrome ?? '-',
    nodeVersion: process.versions.node ?? '-',
    platform: process.platform
  }))

  ipcMain.handle(IPC.APP_GET_WELCOME_STATE, async (): Promise<WelcomeStateResponse> => {
    const hasSeenWelcome = getHasSeenWelcome()
    const previousVersion = getLastSeenSplashVersion()
    const currentVersion = app.getVersion()
    const showSplash = !hasSeenWelcome || previousVersion !== currentVersion
    return { hasSeenWelcome, showSplash, previousVersion, currentVersion }
  })

  ipcMain.handle(IPC.APP_SET_WELCOME_SEEN, async (): Promise<{ ok: true }> => {
    setHasSeenWelcome(true)
    return { ok: true }
  })

  ipcMain.handle(IPC.APP_SET_SPLASH_SEEN, async (): Promise<{ ok: true }> => {
    setLastSeenSplashVersion(app.getVersion())
    return { ok: true }
  })

  ipcMain.handle(IPC.APP_GET_DISPLAY_SETTINGS, async (): Promise<DisplaySettings> => getDisplaySettings())

  ipcMain.handle(
    IPC.APP_SET_DISPLAY_SETTINGS,
    async (_e, patch: Partial<DisplaySettings>): Promise<DisplaySettings> => {
      const next = setDisplaySettings(patch)
      // Create/tear down the tray as soon as the preference flips, without a restart.
      if (patch.menuBarWidget) syncMenuBarWidget()
      if (patch.windowGlass) applyWindowGlassToMainWindows(next.windowGlass)
      return next
    }
  )

  ipcMain.handle(IPC.MENU_BAR_WIDGET_SET_TRAY_TITLE, (_e, req: { title: string }) => {
    setMenuBarWidgetTrayTitle(req?.title ?? '')
    return { ok: true as const }
  })

  ipcMain.handle(IPC.MENU_BAR_WIDGET_CLOSE_POPUP, () => {
    hideMenuBarWidgetPopup()
    return { ok: true as const }
  })

  ipcMain.handle(IPC.MENU_BAR_WIDGET_OPEN_SETTINGS, () => {
    openMenuBarWidgetSettings()
    return { ok: true as const }
  })

  ipcMain.handle(IPC.MENU_BAR_WIDGET_GROW, (_e, req: { overflow: number }) => {
    growMenuBarWidgetPopup(Number(req?.overflow) || 0)
    return { ok: true as const }
  })

  ipcMain.handle(IPC.APP_GET_FULLSCREEN, (event): { fullscreen: boolean } => {
    const win = windowFromEvent(event)
    return { fullscreen: win?.isFullScreen() ?? false }
  })

  ipcMain.handle(
    IPC.APP_SET_TITLEBAR_OVERLAY,
    (event, req: { color?: unknown; symbolColor?: unknown }): { ok: boolean } => {
      const win = windowFromEvent(event)
      if (!win || process.platform === 'darwin') return { ok: false }
      const color = typeof req?.color === 'string' && HEX_COLOR.test(req.color) ? req.color : null
      const symbolColor =
        typeof req?.symbolColor === 'string' && HEX_COLOR.test(req.symbolColor) ? req.symbolColor : null
      if (!color || !symbolColor) return { ok: false }
      try {
        win.setTitleBarOverlay({ color, symbolColor, height: TITLE_BAR_HEIGHT - 1 })
        win.setBackgroundColor(color)
        return { ok: true }
      } catch {
        // Window was created without an overlay (e.g. a frame-only fallback) — nothing to recolor.
        return { ok: false }
      }
    }
  )

  ipcMain.handle(IPC.APP_TOGGLE_FULLSCREEN, (event): { fullscreen: boolean } => {
    const win = windowFromEvent(event)
    if (!win) return { fullscreen: false }
    const next = !win.isFullScreen()
    win.setFullScreen(next)
    return { fullscreen: next }
  })

  ipcMain.handle(IPC.APP_GET_PROCESS_METRICS, async (): Promise<AppProcessMetricsResponse> => {
    return collectProcessMetrics()
  })

  ipcMain.handle(IPC.APP_GET_HOST_INFO, async (): Promise<AppHostInfoResponse> => {
    return collectHostInfo()
  })

  ipcMain.handle(IPC.APP_CLEAR_CACHE, async (event): Promise<{ ok: true }> => {
    const win = windowFromEvent(event)
    const session = win?.webContents.session ?? BrowserWindow.getAllWindows()[0]?.webContents.session
    if (session) {
      await session.clearCache()
      await session.clearStorageData({
        storages: ['shadercache', 'serviceworkers', 'cachestorage']
      })
    }
    if (global.gc) {
      try {
        global.gc()
      } catch {
        // optional --expose-gc only
      }
    }
    return { ok: true }
  })

  ipcMain.handle(IPC.APP_OPEN_DEVTOOLS, (event): { ok: true } => {
    if (app.isPackaged) return { ok: true }
    const win = windowFromEvent(event)
    win?.webContents.openDevTools({ mode: 'detach' })
    return { ok: true }
  })

  ipcMain.handle(IPC.APP_WRITE_DIAGNOSTICS, async (): Promise<AppWriteDiagnosticsResponse | { error: string }> => {
    try {
      const result = writeDiagnosticsReport('manual')
      return { ok: true, ...result }
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(IPC.APP_OPEN_LOGS_DIR, async (): Promise<{ ok: true; path: string } | { error: string }> => {
    try {
      const path = getLogsDir()
      const err = await shell.openPath(path)
      if (err) return { error: err }
      return { ok: true, path }
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(
    IPC.APP_OPEN_CRASH_DUMPS_DIR,
    async (): Promise<{ ok: true; path: string } | { error: string }> => {
      try {
        const path = getCrashDumpsDir()
        const err = await shell.openPath(path)
        if (err) return { error: err }
        return { ok: true, path }
      } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) }
      }
    }
  )

  ipcMain.handle(IPC.APP_OPEN_EXTERNAL_URL, async (_e, req: { url: string }): Promise<{ ok: true } | { error: string }> => {
    try {
      if (!(await openExternalUrl(req?.url))) return { error: 'Only http(s) URLs can be opened' }
      return { ok: true }
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
  })
}
