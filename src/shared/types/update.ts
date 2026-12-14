export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  /** The user asked to install; the app is handing the update to the OS installer and will quit. */
  | 'installing'
  | 'error'

/** Where an update failure came from — check failures must never look like "an update failed to install". */
export type UpdateErrorKind = 'check' | 'download' | 'install'

/** True for failures that involve a real update package (download or install), i.e. banner-worthy. */
export function isUpdatePackageFailure(kind: UpdateErrorKind | null | undefined): boolean {
  return kind === 'download' || kind === 'install'
}

export interface UpdateProgress {
  percent: number
  bytesPerSecond: number
  transferred: number
  total: number
}

export interface UpdateState {
  phase: UpdatePhase
  currentVersion: string
  latestVersion: string | null
  releaseNotes: string | null
  releaseDate: string | null
  progress: UpdateProgress | null
  error: string | null
  /** Present only when `phase === 'error'`. Check failures stay soft (settings only); download
   * failures may show the install banner. */
  errorKind: UpdateErrorKind | null
  skippedVersion: string | null
  /** True once the user dismisses the floating banner with "Remind me later" for the current
   * latestVersion; automatically cleared after a delay so the banner reappears. */
  notificationDismissed: boolean
  /** GitHub release page for the latest version, used for manual download links. */
  releaseUrl: string | null
  /**
   * macOS only: the app runs outside /Applications (straight from the DMG, ~/Downloads, or an
   * App Translocation path). Squirrel.Mac cannot replace a bundle there, so in-app install is
   * blocked until the app is moved.
   */
  needsMoveToApplications?: boolean
}

export interface UpdateSettings {
  checkAutomatically: boolean
  checkOnStartup: boolean
  includePrerelease: boolean
  autoDownload: boolean
  askBeforeInstall: boolean
}

export interface SkipVersionRequest {
  version: string
}
