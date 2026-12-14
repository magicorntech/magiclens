import { Button, Tooltip, message } from 'antd'
import { ArrowRight, BookOpen, Copy, ExternalLink, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AppInfoResponse } from '@shared/types/app'
import { useUpdateStore } from '../../stores/updateStore'
import { useSettingsUiStore } from '../../stores/settingsUiStore'
import { describeUpdate } from '../Update/updateUi'
import { Icon } from '../ui/Icon'
import logo from '../../assets/logo.png'
import magicornLogo from '../../assets/magicorn-logo.png'
import '../Update/updates.css'
import './settingsAbout.css'

const RELEASES_URL = 'https://github.com/magicorntech/magiclens/releases'
const WEBSITE_URL = 'https://magicorn.co/'

const PLATFORM_NAME: Record<string, string> = {
  darwin: 'macOS',
  win32: 'Windows',
  linux: 'Linux'
}

/** Settings → About: who and what this install is, in one glance, plus copyable runtime details. */
export function SettingsAbout({ appInfo }: { appInfo: AppInfoResponse | null }): React.JSX.Element {
  const { t } = useTranslation()
  const updateState = useUpdateStore((s) => s.state)
  const setSection = useSettingsUiStore((s) => s.setSection)
  const view = describeUpdate(updateState, t)
  const platform = appInfo?.platform ? (PLATFORM_NAME[appInfo.platform] ?? appInfo.platform) : null
  const updatePending =
    updateState?.phase === 'available' || updateState?.phase === 'downloading' || updateState?.phase === 'downloaded'

  const rows: Array<[string, string | null | undefined]> = [
    [t('common.version'), appInfo?.version],
    [t('common.build'), appInfo?.buildNumber],
    [t('settings.about.platform'), platform],
    ['Electron', appInfo?.electronVersion],
    ['Chromium', appInfo?.chromeVersion],
    ['Node.js', appInfo?.nodeVersion]
  ]

  async function copyDetails(): Promise<void> {
    const text = ['MagicLens', ...rows.filter(([, v]) => !!v).map(([k, v]) => `${k}: ${v}`)].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      void message.success(t('settings.about.copied'))
    } catch {
      void message.error(t('settings.about.copyFailed'))
    }
  }

  const open = (url: string): void => void window.api.app.openExternalUrl(url)

  return (
    <div className="ml-about">
      <section className="ml-about-hero">
        <img src={logo} alt="" className="ml-about-hero__logo" draggable={false} />
        <div className="ml-about-hero__copy">
          <h2 className="ml-about-hero__name">MagicLens</h2>
          <p className="ml-about-hero__tagline">{t('settings.about.tagline')}</p>
          <div className="ml-about-hero__chips">
            {appInfo?.version ? <span className="ml-update-version is-new">v{appInfo.version}</span> : null}
            {appInfo?.buildNumber ? (
              <span className="ml-about-chip">
                {t('common.build')} {appInfo.buildNumber}
              </span>
            ) : null}
            {platform ? <span className="ml-about-chip">{platform}</span> : null}
          </div>
        </div>
        <button
          type="button"
          className={`ml-about-hero__status is-${view.tone}`}
          onClick={() => setSection('updates')}
        >
          <span className="ml-about-hero__dot" aria-hidden />
          <span className="ml-about-hero__status-copy">
            <span className="ml-about-hero__status-title">
              {updatePending ? view.title : updateState?.phase === 'not-available' ? view.title : t('settings.about.updates')}
            </span>
            <span className="ml-about-hero__status-hint">{t('settings.about.openUpdates')}</span>
          </span>
          <Icon icon={ArrowRight} variant="micro" />
        </button>
      </section>

      <section className="ml-about-card">
        <header className="ml-about-card__head">
          <span>{t('settings.about.details')}</span>
          <Tooltip title={t('settings.about.copyHint')}>
            <Button size="small" type="text" icon={<Icon icon={Copy} variant="micro" />} onClick={() => void copyDetails()}>
              {t('settings.about.copy')}
            </Button>
          </Tooltip>
        </header>
        <dl className="ml-about-details">
          {rows.map(([label, value]) => (
            <div key={label} className="ml-about-details__row">
              <dt>{label}</dt>
              <dd>{value || '—'}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="ml-about-links">
        <button type="button" className="ml-about-link" onClick={() => open(RELEASES_URL)}>
          <Icon icon={BookOpen} variant="detail" />
          <span className="ml-about-link__copy">
            <span className="ml-about-link__title">{t('settings.about.releases')}</span>
            <span className="ml-about-link__hint">{t('settings.about.releasesHint')}</span>
          </span>
          <Icon icon={ExternalLink} variant="micro" className="ml-about-link__out" />
        </button>
        <button type="button" className="ml-about-link" onClick={() => open(WEBSITE_URL)}>
          <Icon icon={Globe} variant="detail" />
          <span className="ml-about-link__copy">
            <span className="ml-about-link__title">{t('settings.about.website')}</span>
            <span className="ml-about-link__hint">magicorn.co</span>
          </span>
          <Icon icon={ExternalLink} variant="micro" className="ml-about-link__out" />
        </button>
      </div>

      <button type="button" className="ml-about-maker" onClick={() => open(WEBSITE_URL)}>
        <span className="ml-about-maker__logo">
          <img src={magicornLogo} alt="Magicorn" draggable={false} />
        </span>
        <span className="ml-about-maker__copy">
          <span className="ml-about-maker__label">{t('settings.about.developedBy')}</span>
          <span className="ml-about-maker__name">Magicorn</span>
        </span>
        <Icon icon={ExternalLink} variant="micro" className="ml-about-link__out" />
      </button>
    </div>
  )
}
