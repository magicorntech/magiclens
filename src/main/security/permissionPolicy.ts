import { isAppOrigin, isAppUrl, type AppPage } from './urlPolicy'

/** Who is asking: the app's own page, or any other page (an embedded cluster app, a sub-frame). */
export type PermissionScope = 'app' | 'embedded'

/** Harmless for any page, embedded Grafana / Argo CD / Prometheus included. */
const ANY_PAGE = new Set(['clipboard-sanitized-write', 'fullscreen'])

/** Only the app page: Molly voice needs the microphone, the UI reads the clipboard and notifies. */
const APP_PAGE_ONLY = new Set(['media', 'notifications', 'clipboard-read', 'deprecated-sync-clipboard-read'])

export interface PermissionRequester {
  /** Sessions other than the default one only ever host embedded cluster apps. */
  isDefaultSession: boolean
  requestingUrl?: string | null
  requestingOrigin?: string | null
  appPage: AppPage
}

export function permissionScope(requester: PermissionRequester): PermissionScope {
  if (!requester.isDefaultSession) return 'embedded'
  if (requester.requestingUrl) return isAppUrl(requester.requestingUrl, requester.appPage) ? 'app' : 'embedded'
  if (requester.requestingOrigin) return isAppOrigin(requester.requestingOrigin, requester.appPage) ? 'app' : 'embedded'
  return 'embedded'
}

/**
 * Deny by default. Geolocation, MIDI, HID, serial, USB, screen capture, `openExternal` and
 * anything unknown are refused for every page; the camera is refused even for the app page.
 */
export function isPermissionAllowed(permission: string, scope: PermissionScope, media?: { video?: boolean }): boolean {
  if (ANY_PAGE.has(permission)) return true
  if (scope !== 'app') return false
  if (permission === 'media') return media?.video !== true
  return APP_PAGE_ONLY.has(permission)
}
