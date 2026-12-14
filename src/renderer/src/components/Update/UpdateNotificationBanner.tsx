import { useEffect, useRef } from 'react'
import { Button, message } from 'antd'
import { ArrowRight, CircleAlert, Download, FolderInput, Loader2, RefreshCw, RotateCcw, X } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { isUpdatePackageFailure } from '@shared/types/update'
import { Icon } from '../ui/Icon'
import { useUpdateStore } from '../../stores/updateStore'
import { useSettingsUiStore } from '../../stores/settingsUiStore'
import logo from '../../assets/logo.png'
import { describeUpdate, progressSummary } from './updateUi'
import './updates.css'

/**
 * Floating card, bottom-right, while there is an update to act on: available, downloading,
 * ready to install, installing, or a real download/install failure. Same wording and tones as
 * Settings → Updates (updateUi.ts).
 */
export function UpdateNotificationBanner(): React.JSX.Element | null {
  const { t } = useTranslation()
  const state = useUpdateStore((s) => s.state)
  const download = useUpdateStore((s) => s.download)
  const install = useUpdateStore((s) => s.install)
  const skip = useUpdateStore((s) => s.skip)
  const remindLater = useUpdateStore((s) => s.remindLater)
  const openReleasePage = useUpdateStore((s) => s.openReleasePage)
  const moveToApplications = useUpdateStore((s) => s.moveToApplications)
  const openUpdateSettings = useSettingsUiStore((s) => s.openSettings)
  const lastErrorRef = useRef<string | null>(null)

  useEffect(() => {
    // Only toast real download/install failures — check failures are soft (Settings only)
    // and must never look like "there is an update that broke".
    if (
      state?.phase === 'error' &&
      isUpdatePackageFailure(state.errorKind) &&
      state.error &&
      state.error !== lastErrorRef.current
    ) {
      lastErrorRef.current = state.error
      void message.error(state.error)
    }
  }, [state?.phase, state?.error, state?.errorKind])

  const isSkipped = !!state && state.latestVersion !== null && state.latestVersion === state.skippedVersion
  const showAvailable = !!state && state.phase === 'available' && !state.notificationDismissed && !isSkipped
  const showDownloading = state?.phase === 'downloading'
  const showDownloaded = state?.phase === 'downloaded'
  const showInstalling = state?.phase === 'installing'
  const showError =
    !!state &&
    state.phase === 'error' &&
    isUpdatePackageFailure(state.errorKind) &&
    !!state.error &&
    !!state.latestVersion &&
    !state.notificationDismissed
  const visible = !!state && (showAvailable || showDownloading || showDownloaded || showInstalling || showError)
  const needsMove = !!state?.needsMoveToApplications

  const view = describeUpdate(state, t)
  const percent = Math.max(0, Math.min(100, Math.round(state?.progress?.percent ?? 0)))
  const StateIcon = view.busy ? Loader2 : showError ? CircleAlert : showDownloaded ? RotateCcw : Download
  const details = (
    <Button size="small" type="text" onClick={() => openUpdateSettings('updates')}>
      {t('updates.ui.details')}
    </Button>
  )

  return (
    <AnimatePresence>
      {visible && state ? (
        <motion.div
          key="ml-update-banner"
          role="status"
          aria-live="polite"
          className={`ml-update-banner is-${view.tone}`}
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.7 }}
        >
          <div className="ml-update-banner__head">
            <div className="ml-update-banner__mark">
              <img src={logo} alt="" draggable={false} />
              <span className="ml-update-hero__state" aria-hidden>
                <Icon icon={StateIcon} variant="micro" className={view.busy ? 'ml-icon-spin' : undefined} />
              </span>
            </div>
            <div className="ml-update-banner__copy">
              <div className="ml-update-banner__title">{view.title}</div>
              {state.latestVersion && view.hasNewer ? (
                <div className="ml-update-hero__versions">
                  <span className="ml-update-version">v{state.currentVersion}</span>
                  <Icon icon={ArrowRight} variant="micro" className="ml-update-hero__arrow" />
                  <span className="ml-update-version is-new">v{state.latestVersion}</span>
                </div>
              ) : null}
              {view.description && !showDownloading ? <p className="ml-update-banner__desc">{view.description}</p> : null}
            </div>
            {showAvailable || showError ? (
              <Button
                type="text"
                size="small"
                className="ml-update-banner__close"
                aria-label={t('updates.ui.later')}
                icon={<Icon icon={X} variant="detail" />}
                onClick={() => void remindLater()}
              />
            ) : null}
          </div>

          {showDownloading ? (
            <div className="ml-update-progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <div className="ml-update-progress__track">
                <div className="ml-update-progress__fill" style={{ width: `${percent}%` }} />
              </div>
              <div className="ml-update-progress__meta">
                <span>{progressSummary(state.progress, t) ?? t('updates.ui.starting')}</span>
                <span className="ml-update-progress__pct">{percent}%</span>
              </div>
            </div>
          ) : null}

          {showAvailable ? (
            <div className="ml-update-banner__actions">
              {needsMove ? (
                <Button type="primary" size="small" icon={<Icon icon={FolderInput} variant="detail" />} onClick={() => void moveToApplications()}>
                  {t('updates.ui.moveToApplications')}
                </Button>
              ) : (
                <Button type="primary" size="small" icon={<Icon icon={Download} variant="detail" />} onClick={() => void download()}>
                  {t('updates.ui.downloadShort')}
                </Button>
              )}
              {details}
              <Button size="small" type="text" onClick={() => void skip()}>
                {t('updates.ui.skip')}
              </Button>
            </div>
          ) : null}

          {showError ? (
            <div className="ml-update-banner__actions">
              {needsMove ? (
                <Button type="primary" size="small" icon={<Icon icon={FolderInput} variant="detail" />} onClick={() => void moveToApplications()}>
                  {t('updates.ui.moveToApplications')}
                </Button>
              ) : state.errorKind === 'download' ? (
                <Button type="primary" size="small" icon={<Icon icon={RefreshCw} variant="detail" />} onClick={() => void download()}>
                  {t('updates.ui.tryAgain')}
                </Button>
              ) : null}
              <Button
                type={needsMove || state.errorKind === 'download' ? 'default' : 'primary'}
                size="small"
                icon={<Icon icon={Download} variant="detail" />}
                onClick={() => void openReleasePage()}
              >
                {t('updates.ui.downloadInstaller')}
              </Button>
              {details}
            </div>
          ) : null}

          {showDownloaded ? (
            <div className="ml-update-banner__actions">
              <Button type="primary" size="small" icon={<Icon icon={RotateCcw} variant="detail" />} onClick={() => void install()}>
                {t('updates.ui.restartInstall')}
              </Button>
              {details}
            </div>
          ) : null}
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
