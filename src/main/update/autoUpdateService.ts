import { app, autoUpdater as nativeAutoUpdater, BrowserWindow, dialog, net, shell } from 'electron'
import { autoUpdater, CancellationToken } from 'electron-updater'
import { IPC } from '@shared/ipc-contract'
import {
  isUpdatePackageFailure,
  type UpdateErrorKind,
  type UpdateSettings,
  type UpdateState
} from '@shared/types/update'
import {
  getSkippedVersion,
  getUpdateSettings,
  setSkippedVersion,
  setUpdateSettings
} from '../persistence/appSettings'
import { prepareForInstallerQuit } from '../appShutdown'

const AUTO_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000 // 4 hours
const REMIND_LATER_DELAY_MS = 60 * 60 * 1000 // 1 hour
const RELEASES_BASE_URL = 'https://github.com/magicorntech/magiclens/releases'
const RESUME_CHECK_DELAY_MS = 8_000
/** Tag can exist before CI finishes uploading latest-*.yml + installers. */
const ARTIFACTS_PENDING_RETRY_MS = 3 * 60 * 1000
/** Cap quiet retries (~2h) so a permanently broken release does not poll forever. */
const ARTIFACTS_PENDING_MAX_RETRIES = 40
/** No download-progress event for this long means the transfer is stuck, not slow. */
const DOWNLOAD_STALL_MS = 90_000
/**
 * After "Restart & Install" the app must quit on its own. On macOS Squirrel.Mac first copies,
 * unpacks and signature-checks the ~170 MB zip, which can take a while on slower disks, so the
 * watchdog is generous; if the app is still alive after this the install silently failed.
 */
const INSTALL_WATCHDOG_MS = process.platform === 'darwin' ? 180_000 : 60_000

const isMac = process.platform === 'darwin'

/*
 * macOS auto-update — why it used to work "sometimes".
 *
 * electron-updater downloads the zip itself and then serves it to Squirrel.Mac (the native
 * updater) through a localhost proxy. Squirrel then unpacks it, checks the code signature against
 * the running app and stages it. With `autoInstallOnAppQuit = false` that Squirrel stage did not
 * start until the user clicked "Restart & Install", so:
 *   - the click appeared to do nothing for up to a minute while Squirrel worked in silence;
 *   - any Squirrel failure (signature mismatch, read-only/translocated location, disk error)
 *     arrived as an `error` event while the phase was `downloaded`, was classified as a *check*
 *     failure and swallowed, leaving "Update ready to install" on screen forever.
 *
 * Now, on macOS, Squirrel stages right after the download (`autoInstallOnAppQuit = true`), the
 * moment it is really ready is tracked from the native `update-downloaded` event, install
 * failures are reported as such, and a watchdog surfaces a manual-download fallback if the app
 * did not quit after an install request.
 */

let autoCheckTimer: ReturnType<typeof setInterval> | null = null
let remindLaterTimer: ReturnType<typeof setTimeout> | null = null
let resumeCheckTimer: ReturnType<typeof setTimeout> | null = null
let artifactsPendingRetryTimer: ReturnType<typeof setTimeout> | null = null
let artifactsPendingRetries = 0
let initialized = false
/** Tracks whether the current updater operation is a metadata check or an artifact download. */
let inFlightKind: UpdateErrorKind | null = null
/** `checkForUpdates({ manual })` — needed because the updater `error` event has no options bag. */
let checkRequestedManual = false
/** macOS: Squirrel.Mac has fetched, verified and staged the update (native `update-downloaded`). */
let nativeUpdateStaged = false
let downloadCancellation: CancellationToken | null = null
let downloadStallTimer: ReturnType<typeof setInterval> | null = null
let lastDownloadActivityAt = 0
let installWatchdogTimer: ReturnType<typeof setTimeout> | null = null
/** The failure the updater `error` event already handled; `checkForUpdates()` rejects with the same object. */
let reportedError: unknown = null
/** Returns true while an unattended restart would destroy work in progress (open terminal sessions, …). */
let autoInstallGuard: (() => boolean) | null = null
/** The automatic restart was skipped for the downloaded update; it installs on request or on quit. */
let autoInstallDeferred = false

let state: UpdateState = {
  phase: 'idle',
  currentVersion: '0.0.0',
  latestVersion: null,
  releaseNotes: null,
  releaseDate: null,
  progress: null,
  error: null,
  errorKind: null,
  skippedVersion: getSkippedVersion(),
  notificationDismissed: false,
  releaseUrl: null,
  needsMoveToApplications: false
}

/**
 * macOS refuses to let Squirrel replace a bundle that is not in an Applications folder — most
 * often because the user launched it straight from the DMG or ~/Downloads, which macOS runs from
 * a read-only App Translocation path.
 */
function macLocationBlocksInstall(): boolean {
  if (!isMac || !app.isPackaged) return false
  try {
    return !app.isInApplicationsFolder()
  } catch {
    return false
  }
}

const MOVE_TO_APPLICATIONS_MESSAGE =
  'MagicLens is running from outside the Applications folder, so macOS will not let it replace itself. ' +
  'Move it to Applications (one click) and the update installs normally.'

function normalizeReleaseNotes(notes: string | { version: string; note?: string | null }[] | null | undefined): string | null {
  if (!notes) return null
  if (typeof notes === 'string') return notes
  return notes.map((entry) => `## ${entry.version}\n${entry.note ?? ''}`).join('\n\n')
}

function broadcastState(): void {
  // Every live window, not one remembered at startup: on macOS the main window can be closed and
  // re-created while the app keeps running, and the new one must keep receiving status.
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.isDestroyed()) continue
    const wc = window.webContents
    if (!wc || wc.isDestroyed()) continue
    try {
      wc.send(IPC.UPDATE_STATE_CHANGED, state)
    } catch {
      // Window can die between the isDestroyed checks and send (quit / reload).
    }
  }
}

function setState(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch }
  broadcastState()
}

/**
 * electron-updater's Windows verifier dumps the entire Authenticode JSON (certificates,
 * thumbprints, StatusMessage, …) into the Error message. That's useful in a log, useless
 * and alarming in the UI. Collapse the known "Apple cert on a Windows installer" failure
 * into a short instruction; leave anything else as a one-line message.
 */
function describeUpdaterError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  const isPublisherMismatch =
    raw.includes('not signed by the application owner') ||
    raw.includes('Developer ID Application') ||
    raw.includes('Sertifika zinciri') ||
    /certificate chain could not be built/i.test(raw)
  if (isPublisherMismatch) {
    return (
      'This Windows update is not signed with a trusted Windows certificate, so it cannot be installed automatically. ' +
      'Download the installer from the GitHub release page and run it by hand — that replaces the app in place.'
    )
  }
  const firstLine = raw.split('\n')[0]?.trim() ?? raw
  return firstLine.length > 280 ? `${firstLine.slice(0, 277)}…` : firstLine
}

/**
 * Tag push creates the GitHub Release before CI finishes electron-builder publish.
 * Until then electron-updater 404s on latest-mac.yml / latest.yml / latest-linux.yml —
 * that is not a broken update, just "not ready yet".
 */
function isReleaseArtifactsPending(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err)
  if (/Cannot find latest(-(mac|linux))?\.yml/i.test(raw)) return true
  if (/latest(-(mac|linux))?\.yml/i.test(raw) && /\b404\b|HttpError:\s*404|ENOTFOUND|not found/i.test(raw)) {
    return true
  }
  return false
}

function scheduleArtifactsPendingRetry(): void {
  if (artifactsPendingRetryTimer) return
  if (artifactsPendingRetries >= ARTIFACTS_PENDING_MAX_RETRIES) {
    console.warn('[update] Giving up quiet retries — release artifacts still missing.')
    return
  }
  artifactsPendingRetries += 1
  artifactsPendingRetryTimer = setTimeout(() => {
    artifactsPendingRetryTimer = null
    // Quiet background probe — never surfaces UI until update-available fires with real metadata.
    void checkForUpdates({ manual: false })
  }, ARTIFACTS_PENDING_RETRY_MS)
}

function clearArtifactsPendingRetries(): void {
  artifactsPendingRetries = 0
  if (artifactsPendingRetryTimer) {
    clearTimeout(artifactsPendingRetryTimer)
    artifactsPendingRetryTimer = null
  }
}

const RELEASE_NOT_READY_MESSAGE =
  'The newest release is still being published, so its update files are not available yet. Try again in a few minutes.'

/**
 * Check failures (no update package involved) must never surface as "update install failed".
 * Auto-checks go silent; a manual check still records a soft `errorKind: 'check'` for Settings.
 * Missing release YAMLs (CI still uploading): quiet-retry until ready; only a manual check is told.
 */
function handleUpdaterFailure(err: unknown, kind: UpdateErrorKind, options?: { manual?: boolean }): void {
  const pending = isReleaseArtifactsPending(err)
  if (pending) {
    console.warn(`[update] ${kind} — release artifacts not ready yet (silent, will retry):`, err)
  } else {
    console.error(`[update] ${kind} failed:`, err)
  }
  inFlightKind = null

  if (pending) {
    scheduleArtifactsPendingRetry()
    // Show nothing until installers exist. Keep an already-confirmed download in flight;
    // otherwise clear checking/error so the UI stays quiet.
    if (state.phase === 'downloading' || state.phase === 'downloaded') {
      setState({ error: null, errorKind: null })
      return
    }
    if (options?.manual) {
      // The user asked and is waiting on "Checking…": say why there is no answer.
      setState({
        phase: 'error',
        error: RELEASE_NOT_READY_MESSAGE,
        errorKind: 'check',
        progress: null
      })
      return
    }
    setState({
      phase: 'idle',
      error: null,
      errorKind: null,
      progress: null
    })
    return
  }

  if (kind === 'check') {
    const soft = describeUpdaterError(err)
    if (options?.manual) {
      setState({
        phase: 'error',
        error: soft,
        errorKind: 'check',
        progress: null
      })
      return
    }
    // Background check failed — restore prior "available" UI if we already knew about a version,
    // otherwise return to idle. Never show an install-error banner for a failed probe.
    if (state.latestVersion && (state.phase === 'checking' || state.phase === 'error' || state.phase === 'idle')) {
      setState({
        phase: 'available',
        error: null,
        errorKind: null,
        progress: null
      })
      return
    }
    setState({
      phase: state.phase === 'downloading' || state.phase === 'downloaded' ? state.phase : 'idle',
      error: null,
      errorKind: null,
      progress: null
    })
    return
  }

  stopDownloadStallWatch()
  clearInstallWatchdog()
  setState({
    phase: 'error',
    error: describeUpdaterError(err),
    errorKind: kind,
    progress: null
  })
}

function stopDownloadStallWatch(): void {
  if (downloadStallTimer) {
    clearInterval(downloadStallTimer)
    downloadStallTimer = null
  }
}

/**
 * A dropped connection mid-download leaves electron-updater waiting forever, and while the phase
 * is `downloading` every later check is skipped — the classic "stuck at 43%". Cancel a transfer
 * that made no progress for DOWNLOAD_STALL_MS and let the user retry.
 */
function startDownloadStallWatch(): void {
  stopDownloadStallWatch()
  lastDownloadActivityAt = Date.now()
  downloadStallTimer = setInterval(() => {
    if (state.phase !== 'downloading' && inFlightKind !== 'download') {
      stopDownloadStallWatch()
      return
    }
    if (Date.now() - lastDownloadActivityAt < DOWNLOAD_STALL_MS) return
    stopDownloadStallWatch()
    const token = downloadCancellation
    downloadCancellation = null
    inFlightKind = null
    try {
      token?.cancel()
    } catch {
      // Already settled.
    }
    setState({
      phase: 'error',
      error: 'The update download stopped making progress. Check your connection and try again.',
      errorKind: 'download',
      progress: null
    })
  }, 10_000)
}

function clearInstallWatchdog(): void {
  if (installWatchdogTimer) {
    clearTimeout(installWatchdogTimer)
    installWatchdogTimer = null
  }
}

function isCancellation(err: unknown): boolean {
  return err instanceof Error && (err.name === 'CancellationError' || /cancell?ed/i.test(err.message))
}

/**
 * `electron-updater`'s GitHub provider always resolves release asset URLs over HTTPS and, for
 * every platform, verifies the downloaded file's sha512 checksum against the value published in
 * the provider metadata (latest.yml / latest-mac.yml / latest-linux.yml) before it will install
 * it - a corrupted or tampered artifact is rejected automatically. On Windows/macOS, if the
 * packaged app and the update artifact are code-signed, the OS-level signature is also validated
 * during install. We never disable these checks.
 */
function registerUpdaterEvents(): void {
  autoUpdater.on('checking-for-update', () => {
    inFlightKind = 'check'
    // Background / quiet artifact retries must not flash "Checking…" in Settings.
    if (checkRequestedManual) {
      setState({ phase: 'checking', error: null, errorKind: null })
    } else {
      setState({ error: null, errorKind: null })
    }
  })

  autoUpdater.on('update-available', (info) => {
    inFlightKind = null
    checkRequestedManual = false
    clearArtifactsPendingRetries()
    const skipped = getSkippedVersion()
    const blockedByLocation = macLocationBlocksInstall()
    setState({
      phase: 'available',
      latestVersion: info.version,
      releaseNotes: normalizeReleaseNotes(info.releaseNotes),
      releaseDate: info.releaseDate ?? null,
      releaseUrl: `${RELEASES_BASE_URL}/tag/v${info.version}`,
      skippedVersion: skipped,
      notificationDismissed: false,
      needsMoveToApplications: blockedByLocation,
      error: null,
      errorKind: null
    })
    // Downloading 170 MB that macOS will refuse to install helps nobody.
    if (skipped !== info.version && getUpdateSettings().autoDownload && !blockedByLocation) {
      void downloadUpdate()
    }
  })

  autoUpdater.on('update-not-available', () => {
    inFlightKind = null
    checkRequestedManual = false
    clearArtifactsPendingRetries()
    setState({
      phase: 'not-available',
      latestVersion: null,
      releaseNotes: null,
      releaseDate: null,
      releaseUrl: null,
      error: null,
      errorKind: null,
      progress: null
    })
  })

  autoUpdater.on('error', (err) => {
    // A cancelled (stalled) download is reported by the stall watchdog itself.
    if (isCancellation(err)) return
    reportedError = err
    // Once a package is on disk, any further failure comes from installing it (on macOS that is
    // Squirrel.Mac staging the zip). Treating those as check failures is what used to leave
    // "Update ready to install" on screen with a button that did nothing.
    const kind: UpdateErrorKind =
      inFlightKind === 'install' || state.phase === 'installing' || state.phase === 'downloaded'
        ? 'install'
        : inFlightKind === 'download' || state.phase === 'downloading'
          ? 'download'
          : 'check'
    const manual = checkRequestedManual
    checkRequestedManual = false
    if (kind === 'install') {
      nativeUpdateStaged = false
      handleUpdaterFailure(err, 'install')
      return
    }
    // Transient network blips / still-publishing releases during a check must never look like
    // "update install failed".
    if (kind === 'check' || isReleaseArtifactsPending(err)) {
      handleUpdaterFailure(err, 'check', { manual })
      return
    }
    handleUpdaterFailure(err, kind)
  })

  autoUpdater.on('download-progress', (progress) => {
    inFlightKind = 'download'
    lastDownloadActivityAt = Date.now()
    setState({
      phase: 'downloading',
      error: null,
      errorKind: null,
      progress: {
        percent: progress.percent,
        bytesPerSecond: progress.bytesPerSecond,
        transferred: progress.transferred,
        total: progress.total
      }
    })
  })

  autoUpdater.on('update-downloaded', () => {
    inFlightKind = null
    stopDownloadStallWatch()
    downloadCancellation = null
    // Do not knock a running install back to "ready".
    if (state.phase !== 'installing') {
      setState({ phase: 'downloaded', progress: null, error: null, errorKind: null })
    }
    autoInstallDeferred = false
    if (!getUpdateSettings().askBeforeInstall) {
      // "Ask before install" is disabled - proceed straight to install/restart, unless that
      // would cut off work in progress. Asked when the restart is due, not when the download ended.
      setTimeout(() => {
        if (autoInstallBlocked()) deferAutoInstall()
        else installUpdate()
      }, 1000)
    }
  })

  if (isMac) {
    // electron-updater fires its own `update-downloaded` as soon as the zip is on disk, *before*
    // Squirrel.Mac has verified and staged it. This native event is the real "ready" signal.
    nativeAutoUpdater.on('update-downloaded', () => {
      nativeUpdateStaged = true
    })
  }
}

function autoInstallBlocked(): boolean {
  if (!autoInstallGuard) return false
  try {
    return autoInstallGuard() === true
  } catch (err) {
    // A broken guard must not restart the app under the user's work.
    console.warn('[update] auto-install guard threw; not restarting automatically:', err)
    return true
  }
}

/**
 * Skip the unattended restart and keep the package. The shared UpdateState has no separate phase
 * for this, so it stays `downloaded`: the renderer already offers "Restart & Install" there. Where
 * `autoInstallOnAppQuit` is on (macOS) the staged update is also applied on the next normal quit.
 */
function deferAutoInstall(): void {
  autoInstallDeferred = true
  console.log('[update] Automatic restart skipped while work is in progress; the update stays ready to install.')
  // Anything else by now (an install error, a manual install) already says more than this would.
  if (state.phase !== 'downloaded') return
  setState({ notificationDismissed: false })
}

/**
 * Lets the app veto the automatic restart that follows a download when "ask before install" is
 * off. Return true to keep the app running. Never consulted for an install the user asked for.
 */
export function setAutoInstallGuard(guard: (() => boolean) | null): void {
  autoInstallGuard = guard
}

/** Whether the last downloaded update skipped its automatic restart (diagnostics / tests). */
export function isAutoInstallDeferred(): boolean {
  return autoInstallDeferred
}

function applySettingsToUpdater(settings: UpdateSettings): void {
  autoUpdater.allowPrerelease = settings.includePrerelease
  autoUpdater.autoDownload = false // we always trigger downloads explicitly (respecting autoDownload/askBeforeInstall)
  // macOS: let Squirrel.Mac stage the update right after the download (see the note at the top).
  // A staged update is also applied on the next normal quit, so a user who never clicks
  // "Restart & Install" still ends up on the new version. Windows keeps installing only on request.
  autoUpdater.autoInstallOnAppQuit = isMac
}

function scheduleAutoCheck(settings: UpdateSettings): void {
  if (autoCheckTimer) {
    clearInterval(autoCheckTimer)
    autoCheckTimer = null
  }
  if (settings.checkAutomatically && app.isPackaged) {
    autoCheckTimer = setInterval(() => {
      void checkForUpdates({ manual: false })
    }, AUTO_CHECK_INTERVAL_MS)
  }
}

function schedulePostResumeUpdateCheck(): void {
  if (resumeCheckTimer) clearTimeout(resumeCheckTimer)
  resumeCheckTimer = setTimeout(() => {
    resumeCheckTimer = null
    if (!getUpdateSettings().checkAutomatically) return
    void checkForUpdates({ manual: false })
  }, RESUME_CHECK_DELAY_MS)
}

/** Soft re-check after sleep — never surfaces check failures as install errors. */
export function onSystemResumeForUpdates(): void {
  schedulePostResumeUpdateCheck()
}

export function initAutoUpdater(): void {
  if (initialized) return
  initialized = true

  setState({ currentVersion: app.getVersion() })

  autoUpdater.forceDevUpdateConfig = false
  autoUpdater.disableWebInstaller = true

  registerUpdaterEvents()

  const settings = getUpdateSettings()
  applySettingsToUpdater(settings)
  scheduleAutoCheck(settings)

  if (!app.isPackaged) {
    console.log('[update] Running in development - skipping startup update check (no app-update.yml).')
    return
  }

  if (settings.checkOnStartup) {
    setTimeout(() => void checkForUpdates({ manual: false }), 3000)
  }
}

export async function checkForUpdates(options?: { manual?: boolean }): Promise<void> {
  const manual = options?.manual ?? true

  if (!app.isPackaged) {
    if (manual) {
      setState({
        phase: 'error',
        error: 'Updates can only be checked in a packaged build of MagicLens.',
        errorKind: 'check'
      })
    }
    return
  }

  if (!net.isOnline()) {
    if (manual) {
      setState({
        phase: 'error',
        error: 'No network connection — try again when you are online.',
        errorKind: 'check'
      })
    } else {
      setState({ phase: 'idle', error: null, errorKind: null })
    }
    return
  }

  // Don't interrupt an in-flight download or install with a check.
  if (state.phase === 'downloading' || state.phase === 'downloaded' || state.phase === 'installing') {
    return
  }

  try {
    checkRequestedManual = manual
    inFlightKind = 'check'
    applySettingsToUpdater(getUpdateSettings())
    await autoUpdater.checkForUpdates()
  } catch (err) {
    // electron-updater emits `error` and then rejects with the same object. Handling it again
    // re-ran it as a background failure and wiped the message a manual check had just shown.
    if (err === reportedError) return
    checkRequestedManual = false
    handleUpdaterFailure(err, 'check', { manual })
  }
}

export async function downloadUpdate(): Promise<void> {
  if (macLocationBlocksInstall()) {
    setState({
      phase: 'error',
      error: MOVE_TO_APPLICATIONS_MESSAGE,
      errorKind: 'install',
      needsMoveToApplications: true,
      progress: null
    })
    return
  }
  // electron-updater dedupes concurrent downloads itself, but our stall watchdog must not restart.
  if (state.phase === 'downloading' && downloadCancellation) return
  const token = new CancellationToken()
  downloadCancellation = token
  inFlightKind = 'download'
  nativeUpdateStaged = false
  setState({ phase: 'downloading', error: null, errorKind: null, progress: state.progress })
  startDownloadStallWatch()
  try {
    await autoUpdater.downloadUpdate(token)
  } catch (err) {
    // Cancelled by the stall watchdog — it already reported the failure.
    if (token.cancelled || isCancellation(err)) return
    if (downloadCancellation === token) downloadCancellation = null
    // The `error` event usually reports the same failure first; keep its classification.
    if (state.phase === 'error' && isUpdatePackageFailure(state.errorKind)) return
    // On macOS the promise also covers Squirrel staging; a failure there is an install failure.
    const kind: UpdateErrorKind = state.phase === 'downloaded' || state.phase === 'installing' ? 'install' : 'download'
    handleUpdaterFailure(err, kind)
  }
}

export function installUpdate(): void {
  // A second click while the OS installer is already taking over must not queue another install.
  if (state.phase === 'installing') return
  if (macLocationBlocksInstall()) {
    setState({
      phase: 'error',
      error: MOVE_TO_APPLICATIONS_MESSAGE,
      errorKind: 'install',
      needsMoveToApplications: true
    })
    return
  }
  inFlightKind = 'install'
  autoInstallDeferred = false
  setState({ phase: 'installing', error: null, errorKind: null, progress: null })

  clearInstallWatchdog()
  installWatchdogTimer = setTimeout(() => {
    installWatchdogTimer = null
    // Still alive: the OS installer never took over.
    if (state.phase !== 'installing') return
    inFlightKind = null
    setState({
      phase: 'error',
      errorKind: 'install',
      error:
        'MagicLens could not finish installing the update by itself. Download the installer from the release page and open it — your settings and clusters are kept.'
    })
  }, INSTALL_WATCHDOG_MS)

  // Stop terminals, port-forwards, exec sessions first (see appShutdown.ts), and
  // only then hand over to the installer — the renderer also gets time to paint "Installing…".
  void prepareForInstallerQuit()
    .catch((err) => console.warn('[update] pre-install shutdown failed:', err))
    .then(() => {
      try {
        if (isMac) {
          // If Squirrel has not staged yet, electron-updater waits for it and then quits.
          autoUpdater.quitAndInstall()
        } else {
          // Windows NSIS: keep the installer visible (not /S). If a file is still locked it shows
          // Retry instead of silently aborting half-way and leaving an empty install folder.
          // --force-run relaunches MagicLens when it finishes.
          autoUpdater.quitAndInstall(false, true)
        }
      } catch (err) {
        handleUpdaterFailure(err, 'install')
      }
    })
}

/** Whether Squirrel.Mac has already staged the update (diagnostics / tests). */
export function isNativeUpdateStaged(): boolean {
  return nativeUpdateStaged
}

/**
 * macOS: move the bundle into /Applications and relaunch from there, so Squirrel can replace it
 * on the next update. Electron handles the copy, the "replace existing?" conflict and the relaunch.
 */
export async function moveToApplicationsFolder(): Promise<boolean> {
  if (!isMac || !app.isPackaged) return false
  const { response } = await dialog.showMessageBox({
    type: 'question',
    buttons: ['Move to Applications', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
    message: 'Move MagicLens to the Applications folder?',
    detail: 'MagicLens will restart from Applications. Updates can then install automatically.',
    noLink: true
  })
  if (response !== 0) return false
  try {
    return app.moveToApplicationsFolder({
      conflictHandler: () => true
    })
  } catch (err) {
    setState({
      phase: 'error',
      errorKind: 'install',
      error: `Could not move MagicLens: ${err instanceof Error ? err.message : String(err)}. Drag it into Applications in Finder instead.`
    })
    return false
  }
}

export function openReleasePage(): void {
  const url = state.releaseUrl ?? RELEASES_BASE_URL
  void shell.openExternal(url)
}

export function skipVersion(version: string): void {
  setSkippedVersion(version)
  setState({ skippedVersion: version })
}

export function remindLater(): void {
  setState({ notificationDismissed: true })
  if (remindLaterTimer) clearTimeout(remindLaterTimer)
  remindLaterTimer = setTimeout(() => {
    setState({ notificationDismissed: false })
  }, REMIND_LATER_DELAY_MS)
}

export function getUpdateState(): UpdateState {
  // Demo mode never starts the updater; still report the real version rather than 0.0.0.
  if (!initialized && state.currentVersion === '0.0.0') state = { ...state, currentVersion: app.getVersion() }
  return state
}

export function getUpdateSettingsSnapshot(): UpdateSettings {
  return getUpdateSettings()
}

export function updateUpdateSettings(patch: Partial<UpdateSettings>): UpdateSettings {
  const next = setUpdateSettings(patch)
  applySettingsToUpdater(next)
  scheduleAutoCheck(next)
  return next
}
