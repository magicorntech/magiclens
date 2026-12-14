import type { TFunction } from 'i18next'
import { isUpdatePackageFailure, type UpdateProgress, type UpdateState } from '@shared/types/update'

/** Status tone, mapped onto the --ml-status-* tokens: never changes meaning between themes. */
export type UpdateTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

export interface UpdateView {
  tone: UpdateTone
  title: string
  description: string
  /** True while something is moving (checking, downloading, installing). */
  busy: boolean
  /** A newer version than the running one is known. */
  hasNewer: boolean
  skipped: boolean
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`
}

export function progressSummary(progress: UpdateProgress | null | undefined, t: TFunction): string | null {
  if (!progress || progress.total <= 0) return null
  const parts = [
    t('updates.ui.ofTotal', {
      done: formatBytes(progress.transferred),
      total: formatBytes(progress.total)
    })
  ]
  if (progress.bytesPerSecond > 0) parts.push(`${formatBytes(progress.bytesPerSecond)}/s`)
  return parts.join(' · ')
}

/** One place that turns the updater state into what the UI says, shared by Settings and the banner. */
export function describeUpdate(state: UpdateState | null, t: TFunction): UpdateView {
  const phase = state?.phase ?? 'idle'
  const current = state?.currentVersion ?? ''
  const latest = state?.latestVersion ?? ''
  const hasNewer = !!state?.latestVersion && state.latestVersion !== state.currentVersion
  const skipped = !!state?.latestVersion && state.latestVersion === state.skippedVersion
  const base = { hasNewer, skipped }

  switch (phase) {
    case 'checking':
      return { ...base, tone: 'info', busy: true, title: t('updates.ui.checking'), description: t('updates.ui.checkingHint') }
    case 'available':
      if (skipped) {
        return { ...base, tone: 'neutral', busy: false, title: t('updates.ui.skippedTitle', { version: latest }), description: t('updates.ui.skippedHint') }
      }
      return {
        ...base,
        tone: 'info',
        busy: false,
        title: t('updates.ui.availableTitle'),
        description: state?.needsMoveToApplications
          ? t('updates.ui.moveHint', { version: latest })
          : t('updates.ui.availableHint', { version: latest })
      }
    case 'downloading':
      return { ...base, tone: 'info', busy: true, title: t('updates.ui.downloadingTitle'), description: t('updates.ui.downloadingHint', { version: latest }) }
    case 'downloaded':
      return { ...base, tone: 'success', busy: false, title: t('updates.ui.readyTitle'), description: t('updates.ui.readyHint', { version: latest }) }
    case 'installing':
      return { ...base, tone: 'info', busy: true, title: t('updates.ui.installingTitle'), description: t('updates.ui.installingHint') }
    case 'error': {
      const pkg = isUpdatePackageFailure(state?.errorKind)
      const title =
        state?.errorKind === 'download'
          ? t('updates.ui.downloadFailed')
          : state?.errorKind === 'install'
            ? t('updates.ui.installFailed')
            : t('updates.ui.checkFailed')
      return { ...base, tone: pkg ? 'danger' : 'warning', busy: false, title, description: state?.error ?? '' }
    }
    case 'not-available':
      return { ...base, tone: 'success', busy: false, title: t('updates.ui.upToDate'), description: t('updates.ui.upToDateHint', { version: current }) }
    case 'idle':
    default:
      return { ...base, tone: 'neutral', busy: false, title: t('updates.ui.idleTitle', { version: current }), description: t('updates.ui.idleHint') }
  }
}

/**
 * Release notes arrive as HTML (GitHub) or Markdown. Reduce them to plain lines for a list:
 * tags stripped, list markers and headings removed, blank lines dropped. Never rendered as HTML.
 */
export function releaseNoteLines(notes: string | null | undefined): string[] {
  if (!notes) return []
  const text = notes
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h[1-6]|div|ul|ol)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
  return text
    .split('\n')
    .map((line) =>
      line
        .trim()
        .replace(/^#{1,6}\s*/, '')
        .replace(/^[-*•]\s+/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/\[(.+?)\]\((.+?)\)/g, '$1')
    )
    .filter((line) => line.length > 0)
}
