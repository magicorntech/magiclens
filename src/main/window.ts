import { join } from 'node:path'
import { app, BrowserWindow, nativeTheme, screen, shell } from 'electron'
import { IPC } from '@shared/ipc-contract'
import { createAppWebPreferences } from './chromiumPerf'
import { installWindowDiagnostics } from './diagnostics/installHangCrashDiagnostics'

/** Height of the renderer's cluster-tab strip (incl. its 1px bottom border), which doubles as the
 * window title bar. The Windows/Linux overlay stops 1px short so the strip border runs under it. */
export const TITLE_BAR_HEIGHT = 52
/** Centers the 12px macOS traffic lights on the tab strip. */
const TRAFFIC_LIGHT_Y = Math.round((TITLE_BAR_HEIGHT - 12) / 2)

/** First-paint chrome colors, before the renderer reports its real theme surface. */
function initialChromeColors(): { color: string; symbolColor: string } {
  return nativeTheme.shouldUseDarkColors
    ? { color: '#0A1020', symbolColor: '#E7EBF3' } // Midnight background / text
    : { color: '#F7F8FA', symbolColor: '#0F172A' } // Cloud background / text
}

export function createMainWindow(): BrowserWindow {
  const initialChrome = initialChromeColors()
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 480,
    show: false,
    autoHideMenuBar: true,
    // Only affects the Windows/Linux window and taskbar icon — macOS reads the dock icon
    // from app.dock.setIcon (dev) or the packaged .app bundle's Info.plist (prod) instead.
    icon: join(__dirname, '../../resources/icon.png'),
    // Merge the native window chrome into the app's own 52px tab strip on every platform:
    // macOS keeps its traffic lights inset over the left rail, Windows/Linux get a native
    // window-controls overlay (min/max/close) that the renderer recolors to the theme.
    ...(process.platform === 'darwin'
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 16, y: TRAFFIC_LIGHT_Y }
        }
      : {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: {
            color: initialChrome.color,
            symbolColor: initialChrome.symbolColor,
            height: TITLE_BAR_HEIGHT - 1
          }
        }),
    backgroundColor: initialChrome.color,
    webPreferences: createAppWebPreferences()
  })

  window.on('ready-to-show', () => window.show())

  // Right-clicking the title bar's empty (draggable) space opened Windows' own
  // Restore / Move / Size / Close menu. The tab strip shows its own menu there instead.
  // Windows and Linux only; macOS has no system menu on the title bar.
  window.on('system-context-menu', (event, point) => {
    event.preventDefault()
    const dip = screen.screenToDipPoint(point)
    const content = window.getContentBounds()
    window.webContents.send(IPC.APP_TITLEBAR_CONTEXT_MENU, { x: dip.x - content.x, y: dip.y - content.y })
  })
  installWindowDiagnostics(window)

  // When the window is hidden/minimized, nudge Chromium to drop unused GPU/renderer caches.
  let reclaimTimer: ReturnType<typeof setTimeout> | null = null
  const scheduleReclaim = (): void => {
    if (reclaimTimer) clearTimeout(reclaimTimer)
    reclaimTimer = setTimeout(() => {
      reclaimTimer = null
      if (window.isDestroyed() || window.isVisible()) return
      void window.webContents.session.clearCache().catch(() => {})
    }, 60_000)
  }
  window.on('hide', scheduleReclaim)
  window.on('minimize', scheduleReclaim)
  window.on('show', () => {
    if (reclaimTimer) {
      clearTimeout(reclaimTimer)
      reclaimTimer = null
    }
  })

  window.webContents.setWindowOpenHandler((details) => {
    void shell.openExternal(details.url).catch((err) => {
      console.warn('[window] openExternal failed:', details.url, err)
    })
    return { action: 'deny' }
  })

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}
