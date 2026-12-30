import { execFile } from 'node:child_process'
import { app, session, systemPreferences, type Session, type WebContents } from 'electron'
import { getAppPage } from './security/navigationGuard'
import { isPermissionAllowed, permissionScope } from './security/permissionPolicy'

const guardedSessions = new WeakSet<Session>()

function requesterUrl(
  contents: WebContents | null,
  details: { requestingUrl?: string; isMainFrame?: boolean }
): string | undefined {
  if (details.requestingUrl) return details.requestingUrl
  // No frame URL on the request: for the main frame the window's own URL is the same thing.
  if (details.isMainFrame && contents && !contents.isDestroyed()) return contents.getURL()
  return undefined
}

/**
 * Without handlers a session grants every web permission. Each `<webview>` partition is its own
 * session, so the rules go on all of them; see permissionPolicy.ts for who gets what.
 */
function guardSession(target: Session): void {
  if (guardedSessions.has(target)) return
  guardedSessions.add(target)
  const isDefaultSession = target === session.defaultSession

  target.setPermissionRequestHandler((contents, permission, callback, details) => {
    const scope = permissionScope({
      isDefaultSession,
      requestingUrl: requesterUrl(contents, details),
      appPage: getAppPage()
    })
    const video = 'mediaTypes' in details && details.mediaTypes?.includes('video') === true
    callback(isPermissionAllowed(permission, scope, { video }))
  })

  target.setPermissionCheckHandler((contents, permission, requestingOrigin, details) => {
    const scope = permissionScope({
      isDefaultSession,
      requestingUrl: requesterUrl(contents, details),
      requestingOrigin,
      appPage: getAppPage()
    })
    return isPermissionAllowed(permission, scope, { video: details.mediaType === 'video' })
  })
}

/** Deny-by-default web permissions on every session; the app page keeps the microphone (Molly voice). */
export function installMediaPermissions(): void {
  guardSession(session.defaultSession)
  // Registered after the default session exists, so the listener never runs while it is being built.
  app.on('session-created', guardSession)

  if (process.platform === 'darwin') {
    void ensureMicrophoneAccess(false)
  }
}

export interface MicrophoneAccess {
  granted: boolean
  status: string
}

/** Ask macOS for the microphone. Opens Privacy → Microphone when access was already refused. */
export async function ensureMicrophoneAccess(openSettings = true): Promise<MicrophoneAccess> {
  if (process.platform !== 'darwin') return { granted: true, status: 'granted' }
  let status = 'unknown'
  try {
    status = systemPreferences.getMediaAccessStatus('microphone')
  } catch {
    return { granted: true, status: 'unknown' }
  }
  if (status !== 'granted') {
    try {
      const ok = await systemPreferences.askForMediaAccess('microphone')
      status = ok ? 'granted' : systemPreferences.getMediaAccessStatus('microphone')
    } catch {
      status = systemPreferences.getMediaAccessStatus('microphone')
    }
  }
  if (status !== 'granted' && openSettings) openMicrophoneSettings()
  return { granted: status === 'granted', status }
}

function openMicrophoneSettings(): void {
  const urls = [
    'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Microphone',
    'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone'
  ]
  const tryOpen = (index: number): void => {
    const url = urls[index]
    if (!url) return
    execFile('open', [url], (err) => {
      if (err) tryOpen(index + 1)
    })
  }
  tryOpen(0)
}
