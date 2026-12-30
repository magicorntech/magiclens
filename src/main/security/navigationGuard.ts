import { join } from 'node:path'
import { app, type WebContents, type WebPreferences } from 'electron'
import { denyAndOpenExternally } from './externalLinks'
import {
  appNavigationDecision,
  appPageFromDevUrl,
  appPageFromFile,
  guardRoleFor,
  webviewSrcAllowed,
  type AppPage
} from './urlPolicy'

let appPage: AppPage | null = null

/** The page app windows load. Mirrors the loadURL / loadFile choice every window makes. */
export function getAppPage(): AppPage {
  if (appPage) return appPage
  const devPage = app.isPackaged ? null : appPageFromDevUrl(process.env['ELECTRON_RENDERER_URL'])
  appPage = devPage ?? appPageFromFile(join(__dirname, '../renderer/index.html'))
  return appPage
}

/**
 * An embedded cluster app is an ordinary remote web page: it gets no preload and no Node, whatever
 * the `<webview>` attributes ask for. In every build, not just packaged ones.
 */
export function hardenWebviewPreferences(webPreferences: WebPreferences): void {
  const prefs = webPreferences as WebPreferences & { preloadURL?: string }
  delete prefs.preload
  delete prefs.preloadURL
  prefs.nodeIntegration = false
  prefs.nodeIntegrationInSubFrames = false
  prefs.nodeIntegrationInWorker = false
  prefs.contextIsolation = true
  prefs.sandbox = true
  prefs.webSecurity = true
}

type NavigationEvent = { url: string; isMainFrame: boolean; preventDefault: () => void }

/**
 * App windows carry the whole preload API, so their main frame may only ever show the app page.
 * A link in cluster-controlled content (Helm notes, Sparks notes) opens in the system browser.
 */
function holdToAppPage(event: NavigationEvent): void {
  if (!event.isMainFrame) return
  const decision = appNavigationDecision(event.url, getAppPage())
  if (decision === 'allow') return
  event.preventDefault()
  if (decision === 'block-open-external') denyAndOpenExternally(event.url)
  else console.warn('[security] blocked an app window from leaving the app page')
}

export function guardWebContents(contents: WebContents): void {
  const role = guardRoleFor(contents.getType())
  if (role === 'none') return

  // A window may install its own handler later; it goes through the same allowlist.
  contents.setWindowOpenHandler(({ url }) => denyAndOpenExternally(url))
  if (role === 'guest') return

  contents.on('will-navigate', holdToAppPage)
  contents.on('will-redirect', holdToAppPage)
  contents.on('will-attach-webview', (event, webPreferences, params) => {
    hardenWebviewPreferences(webPreferences)
    // Refusing the attach destroys the guest before it loads anything.
    if (!webviewSrcAllowed(params.src)) event.preventDefault()
  })
}

let installed = false

/** Call once, before the first window exists. */
export function installNavigationGuard(): void {
  if (installed) return
  installed = true
  app.on('web-contents-created', (_event, contents) => guardWebContents(contents))
}
