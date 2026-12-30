/**
 * URL decisions shared by the navigation guard, the window-open handlers, the permission
 * handlers and the "open external" IPC. Pure (no Electron import) so every rule is unit-tested.
 */

/** The one page every app window loads: the dev server, or the packaged index.html. */
export type AppPage =
  | { kind: 'origin'; protocol: string; host: string }
  | { kind: 'file'; path: string; caseInsensitive: boolean }

function parseUrl(url: unknown): URL | null {
  if (typeof url !== 'string' || url.length === 0) return null
  try {
    return new URL(url)
  } catch {
    return null
  }
}

function isHttpProtocol(protocol: string): boolean {
  return protocol === 'http:' || protocol === 'https:'
}

export function isHttpUrl(url: unknown): boolean {
  const parsed = parseUrl(url)
  return parsed !== null && isHttpProtocol(parsed.protocol)
}

/**
 * The URL to hand to the system browser, or null when it must not leave the app. Only http(s):
 * `file:`, UNC paths and custom schemes would let a link in cluster-controlled content launch
 * local files or other applications.
 */
export function normalizeExternalUrl(url: unknown): string | null {
  const parsed = parseUrl(url)
  if (!parsed || !isHttpProtocol(parsed.protocol)) return null
  return parsed.toString()
}

export function externalOpenAllowed(url: unknown): boolean {
  return normalizeExternalUrl(url) !== null
}

/** A `<webview>` may only be pointed at a web page, never at a local file or script URL. */
export function webviewSrcAllowed(src: unknown): boolean {
  return isHttpUrl(src)
}

export function appPageFromDevUrl(devUrl: string | undefined): AppPage | null {
  const parsed = parseUrl(devUrl)
  if (!parsed || !isHttpProtocol(parsed.protocol)) return null
  return { kind: 'origin', protocol: parsed.protocol, host: parsed.host }
}

export function appPageFromFile(indexHtmlPath: string, platform: NodeJS.Platform = process.platform): AppPage {
  const windows = platform === 'win32'
  const slashed = windows ? indexHtmlPath.replace(/\\/g, '/') : indexHtmlPath
  return {
    kind: 'file',
    path: slashed.startsWith('/') ? slashed : `/${slashed}`,
    // Chromium upper-cases the drive letter; Windows paths are case-insensitive anyway.
    caseInsensitive: windows
  }
}

function decodePath(pathname: string): string {
  try {
    return decodeURIComponent(pathname)
  } catch {
    return pathname
  }
}

/** True when `url` is the app's own page (any query or hash). Everything else is foreign. */
export function isAppUrl(url: unknown, appPage: AppPage): boolean {
  const parsed = parseUrl(url)
  if (!parsed) return false
  if (appPage.kind === 'origin') {
    // Compared by scheme and host, not `origin`: a `blob:` URL reports its creator's origin.
    return parsed.protocol === appPage.protocol && parsed.host === appPage.host
  }
  // A non-empty host is a UNC share (`file://server/share/...`).
  if (parsed.protocol !== 'file:' || parsed.host !== '') return false
  const path = decodePath(parsed.pathname)
  return appPage.caseInsensitive ? path.toLowerCase() === appPage.path.toLowerCase() : path === appPage.path
}

/**
 * Same question for a bare origin, which is all some permission checks carry. Every `file:` page
 * shares one origin, so a packaged app cannot be told apart from another local file here; callers
 * prefer `isAppUrl` whenever the full URL is known.
 */
export function isAppOrigin(origin: unknown, appPage: AppPage): boolean {
  const parsed = parseUrl(origin)
  if (!parsed) return false
  if (appPage.kind === 'origin') return parsed.protocol === appPage.protocol && parsed.host === appPage.host
  return parsed.protocol === 'file:' && parsed.host === ''
}

export type GuardRole = 'app' | 'guest' | 'none'

/**
 * `webview` is an embedded cluster app; `remote` is the DevTools front-end, which has no preload
 * and navigates on its own. Anything else can carry the preload API and is held to the app page.
 */
export function guardRoleFor(contentsType: string): GuardRole {
  if (contentsType === 'webview') return 'guest'
  if (contentsType === 'remote') return 'none'
  return 'app'
}

export type NavigationDecision = 'allow' | 'block' | 'block-open-external'

/** What an app window does with a main-frame navigation or redirect to `url`. */
export function appNavigationDecision(url: unknown, appPage: AppPage): NavigationDecision {
  if (isAppUrl(url, appPage)) return 'allow'
  return externalOpenAllowed(url) ? 'block-open-external' : 'block'
}
