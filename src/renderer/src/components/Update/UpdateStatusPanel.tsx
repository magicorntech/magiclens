import { Button, Tooltip } from 'antd'
import {
  ArrowRight,
  Check,
  CheckCircle2,
  CircleAlert,
  Download,
  ExternalLink,
  FolderInput,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TriangleAlert
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { whatsNewFor } from '@shared/whatsNew'
import { useUpdateStore } from '../../stores/updateStore'
import { Icon } from '../ui/Icon'
import logo from '../../assets/logo.png'
import { describeUpdate, progressSummary, releaseNoteLines, type UpdateTone } from './updateUi'
import './updates.css'

const TONE_ICON: Record<UpdateTone, typeof Check> = {
  neutral: RefreshCw,
  info: Download,
  success: CheckCircle2,
  warning: TriangleAlert,
  danger: CircleAlert
}

/**
 * One card that says where the app stands and what to do next.
 * `embedded`: shown under the About hero, which already names the app and its version, so the card
 * leads with a status glyph and an "Updates" title instead of repeating them.
 */
export function UpdateStatusPanel({ embedded = false }: { embedded?: boolean }): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const state = useUpdateStore((s) => s.state)
  const check = useUpdateStore((s) => s.check)
  const download = useUpdateStore((s) => s.download)
  const install = useUpdateStore((s) => s.install)
  const skip = useUpdateStore((s) => s.skip)
  const openReleasePage = useUpdateStore((s) => s.openReleasePage)
  const moveToApplications = useUpdateStore((s) => s.moveToApplications)

  const phase = state?.phase ?? 'idle'
  const view = describeUpdate(state, t)
  const current = state?.currentVersion ?? '—'
  const latest = state?.latestVersion
  const percent = Math.max(0, Math.min(100, Math.round(state?.progress?.percent ?? 0)))
  const progressText = progressSummary(state?.progress, t)
  const pending = phase === 'available' || phase === 'downloading' || phase === 'downloaded' || phase === 'installing'
  const showNewer = view.hasNewer && (pending || (phase === 'error' && state?.errorKind !== 'check'))
  const releaseDate = state?.releaseDate ? new Date(state.releaseDate) : null
  const notes = showNewer ? releaseNoteLines(state?.releaseNotes) : []
  const currentNews = whatsNewFor(state?.currentVersion ?? '')
  const StatusIcon = view.busy ? Loader2 : TONE_ICON[view.tone]

  function primaryAction(): React.ReactNode {
    if (phase === 'checking') {
      return (
        <Button loading disabled>
          {t('updates.ui.checkingShort')}
        </Button>
      )
    }
    if (phase === 'available') {
      if (state?.needsMoveToApplications) {
        return (
          <Button type="primary" icon={<Icon icon={FolderInput} variant="detail" />} onClick={() => void moveToApplications()}>
            {t('updates.ui.moveToApplications')}
          </Button>
        )
      }
      return (
        <Button type="primary" icon={<Icon icon={Download} variant="detail" />} onClick={() => void download()}>
          {view.skipped ? t('updates.ui.downloadAnyway') : t('updates.ui.download', { version: latest })}
        </Button>
      )
    }
    if (phase === 'downloading') return null
    if (phase === 'downloaded') {
      return (
        <Button type="primary" icon={<Icon icon={RotateCcw} variant="detail" />} onClick={() => void install()}>
          {t('updates.ui.restartInstall')}
        </Button>
      )
    }
    if (phase === 'installing') {
      return (
        <Button type="primary" loading disabled>
          {t('updates.ui.installingShort')}
        </Button>
      )
    }
    if (phase === 'error' && state?.errorKind === 'download') {
      return (
        <Button type="primary" icon={<Icon icon={RefreshCw} variant="detail" />} onClick={() => void download()}>
          {t('updates.ui.tryAgain')}
        </Button>
      )
    }
    if (phase === 'error' && state?.errorKind === 'install') {
      return (
        <Button type="primary" icon={<Icon icon={Download} variant="detail" />} onClick={() => void openReleasePage()}>
          {t('updates.ui.downloadInstaller')}
        </Button>
      )
    }
    return (
      <Button icon={<Icon icon={RefreshCw} variant="detail" />} onClick={() => void check()}>
        {t('settings.updates.checkNow')}
      </Button>
    )
  }

  const canSkip = phase === 'available' && !view.skipped
  const canRecheck = phase === 'available' || phase === 'downloaded' || (phase === 'error' && state?.errorKind !== 'check')

  return (
    <div className="ml-update-status">
      <section className={`ml-update-hero is-${view.tone}`} aria-live="polite">
        {embedded ? (
          <div className="ml-update-hero__mark ml-update-hero__mark--glyph" aria-hidden>
            <Icon icon={StatusIcon} variant="detail" className={view.busy ? 'ml-icon-spin' : undefined} />
          </div>
        ) : (
          <div className="ml-update-hero__mark">
            <img src={logo} alt="" draggable={false} />
            <span className={`ml-update-hero__state${view.busy ? ' is-busy' : ''}`} aria-hidden>
              <Icon icon={StatusIcon} variant="micro" className={view.busy ? 'ml-icon-spin' : undefined} />
            </span>
          </div>
        )}

        <div className="ml-update-hero__copy">
          <div className="ml-update-hero__title">
            {embedded && phase === 'idle' ? t('settings.about.updates') : view.title}
          </div>
          <div className={`ml-update-hero__versions${embedded && !showNewer ? ' is-hidden' : ''}`}>
            <span className="ml-update-version">v{current}</span>
            {showNewer && latest ? (
              <>
                <Icon icon={ArrowRight} variant="micro" className="ml-update-hero__arrow" />
                <span className="ml-update-version is-new">v{latest}</span>
              </>
            ) : null}
            {showNewer && releaseDate && !Number.isNaN(releaseDate.getTime()) ? (
              <span className="ml-update-hero__date">
                {t('updates.ui.released', {
                  date: releaseDate.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })
                })}
              </span>
            ) : null}
          </div>
          {view.description ? <p className="ml-update-hero__desc">{view.description}</p> : null}
        </div>

        <div className="ml-update-hero__actions">{primaryAction()}</div>

        {phase === 'downloading' ? (
          <div className="ml-update-progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <div className="ml-update-progress__track">
              <div className="ml-update-progress__fill" style={{ width: `${percent}%` }} />
            </div>
            <div className="ml-update-progress__meta">
              <span>{progressText ?? t('updates.ui.starting')}</span>
              <span className="ml-update-progress__pct">{percent}%</span>
            </div>
          </div>
        ) : null}

        {canSkip || canRecheck || state?.releaseUrl ? (
          <div className="ml-update-hero__links">
            {canRecheck ? (
              <Button type="text" size="small" icon={<Icon icon={RefreshCw} variant="micro" />} onClick={() => void check()}>
                {t('updates.ui.checkAgain')}
              </Button>
            ) : null}
            {canSkip ? (
              <Button type="text" size="small" onClick={() => void skip()}>
                {t('updates.ui.skip')}
              </Button>
            ) : null}
            {state?.releaseUrl ? (
              <Tooltip title={t('updates.ui.releasePageHint')}>
                <Button type="text" size="small" icon={<Icon icon={ExternalLink} variant="micro" />} onClick={() => void openReleasePage()}>
                  {t('updates.ui.releasePage')}
                </Button>
              </Tooltip>
            ) : null}
          </div>
        ) : null}
      </section>

      {notes.length > 0 ? (
        <section className="ml-update-notes">
          <header className="ml-update-notes__head">
            <Icon icon={Sparkles} variant="detail" />
            <span>{t('updates.ui.notesTitle', { version: latest })}</span>
          </header>
          <ul className="ml-update-notes__list">
            {notes.slice(0, 14).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {currentNews ? (
        <section className="ml-update-notes is-current">
          <header className="ml-update-notes__head">
            <Icon icon={Check} variant="detail" />
            <span>{t('updates.ui.currentTitle', { version: state?.currentVersion })}</span>
            <span className="ml-update-notes__sub">{currentNews.title}</span>
          </header>
          <ul className="ml-update-notes__list">
            {currentNews.items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
