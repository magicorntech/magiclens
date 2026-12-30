import { useEffect, useState } from 'react'
import { Button, Typography } from 'antd'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Bot,
  Box,
  Check,
  Columns2,
  FileText,
  Globe,
  LayoutDashboard,
  Palette,
  Search,
  Server,
  ShieldCheck,
  Waypoints
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import logo from '../../assets/logo.svg'
import { BrandName } from '../ui/BrandName'
import { APP_LOCALES, APP_LOCALE_LABELS, type AppLocale } from '@shared/types/locale'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { ThemePresetGallery } from './ThemePresetGallery'
import { ThemeToggle } from './ThemeToggle'
import {
  AlertsPreview,
  ExplorerPreview,
  MollyPreview,
  NodesPreview,
  SearchPreview,
  SecurityPreview,
  SparksPreview,
  TopologyPreview,
  WelcomePreview,
  WorkspacePreview
} from './tour/TourPreviews'
import './tour/featureTour.css'

interface FeatureTourScreenProps {
  onFinish: () => void
}

type TourPhase = 'language' | 'theme' | 'slides'

type SlideId =
  | 'welcome'
  | 'workspace'
  | 'explorer'
  | 'search'
  | 'nodes'
  | 'topology'
  | 'security'
  | 'alerts'
  | 'molly'
  | 'sparks'

const SLIDES: Array<{ id: SlideId; icon: typeof Box; Preview: () => React.JSX.Element }> = [
  { id: 'welcome', icon: LayoutDashboard, Preview: WelcomePreview },
  { id: 'workspace', icon: Columns2, Preview: WorkspacePreview },
  { id: 'explorer', icon: Box, Preview: ExplorerPreview },
  { id: 'search', icon: Search, Preview: SearchPreview },
  { id: 'nodes', icon: Server, Preview: NodesPreview },
  { id: 'topology', icon: Waypoints, Preview: TopologyPreview },
  { id: 'security', icon: ShieldCheck, Preview: SecurityPreview },
  { id: 'alerts', icon: BellRing, Preview: AlertsPreview },
  { id: 'molly', icon: Bot, Preview: MollyPreview },
  { id: 'sparks', icon: FileText, Preview: SparksPreview }
]

const POINTS = ['p1', 'p2', 'p3'] as const

const cardMotion = {
  initial: { opacity: 0, x: 28 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -28 },
  transition: { duration: 0.22, ease: [0.23, 1, 0.32, 1] as const }
}

/**
 * Full-screen setup shown on first launch (and from Settings → About): language, then theme, then
 * the feature slides. It follows the theme picked in step two, so that step previews it live.
 */
export function FeatureTourScreen({ onFinish }: FeatureTourScreenProps): React.JSX.Element {
  const { t } = useTranslation()
  const locale = useDisplaySettingsStore((s) => s.locale)
  const setLocale = useDisplaySettingsStore((s) => s.setLocale)
  const [phase, setPhase] = useState<TourPhase>('language')
  const [draftLocale, setDraftLocale] = useState<AppLocale>(locale)
  const [index, setIndex] = useState(0)

  const slide = SLIDES[index]!
  const isLast = index === SLIDES.length - 1
  const isFirst = index === 0

  useEffect(() => {
    setDraftLocale(locale)
  }, [locale])

  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') {
        onFinish()
        return
      }
      if (phase === 'language') {
        if (e.key === 'Enter') {
          e.preventDefault()
          void goToTheme()
        }
        return
      }
      if (phase === 'theme') {
        if (e.key === 'Enter') {
          e.preventDefault()
          goToSlides()
        }
        return
      }
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault()
        if (isLast) onFinish()
        else setIndex((i) => Math.min(SLIDES.length - 1, i + 1))
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        if (index === 0) setPhase('theme')
        else setIndex((i) => Math.max(0, i - 1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, isLast, index, onFinish, draftLocale])

  async function goToTheme(): Promise<void> {
    if (draftLocale !== locale) await setLocale(draftLocale)
    setPhase('theme')
  }

  function goToSlides(): void {
    setIndex(0)
    setPhase('slides')
  }

  const Preview = slide.Preview

  return (
    <div className="ml-tour">
      <div className={`ml-tour__inner${phase === 'slides' ? '' : ' ml-tour__inner--setup'}`}>
        <header className="ml-tour__brand">
          <img src={logo} alt="" className="ml-tour__logo" />
          <BrandName className="ml-tour__brand-name" />
          {phase === 'slides' ? (
            <span className="ml-tour__step ml-tour-mono">
              {index + 1} / {SLIDES.length}
            </span>
          ) : null}
        </header>

        <div className="ml-tour__stage">
          <AnimatePresence mode="wait">
            {phase === 'language' ? (
              <motion.article key="language" className="ml-tour__card ml-tour__card--setup" {...cardMotion}>
                <span className="ml-tour__icon">
                  <Icon icon={Globe} variant="action" />
                </span>
                <Typography.Text className="ml-tour__eyebrow">{APP_LOCALE_LABELS[draftLocale]}</Typography.Text>
                <Typography.Title level={2} className="ml-tour__title">
                  {t('tour.chooseLanguage')}
                </Typography.Title>
                <Typography.Paragraph className="ml-tour__body">{t('tour.languageHint')}</Typography.Paragraph>
                <div className="ml-tour__langs" role="listbox" aria-label={t('tour.chooseLanguage')}>
                  {APP_LOCALES.map((code) => {
                    const selected = draftLocale === code
                    return (
                      <button
                        key={code}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`ml-tour__lang${selected ? ' is-selected' : ''}`}
                        onClick={() => {
                          setDraftLocale(code)
                          void setLocale(code)
                        }}
                      >
                        <span className="ml-tour__lang-code">{code.toUpperCase()}</span>
                        <span className="ml-tour__lang-label">{APP_LOCALE_LABELS[code]}</span>
                      </button>
                    )
                  })}
                </div>
              </motion.article>
            ) : phase === 'theme' ? (
              <motion.article key="theme" className="ml-tour__card ml-tour__card--setup" {...cardMotion}>
                <span className="ml-tour__icon">
                  <Icon icon={Palette} variant="action" />
                </span>
                <Typography.Text className="ml-tour__eyebrow">{t('tour.themeEyebrow')}</Typography.Text>
                <Typography.Title level={2} className="ml-tour__title">
                  {t('tour.chooseTheme')}
                </Typography.Title>
                <Typography.Paragraph className="ml-tour__body">{t('tour.themeHint')}</Typography.Paragraph>
                <div className="ml-tour__mode">
                  <ThemeToggle labeled />
                </div>
                <div className="ml-tour__themes">
                  <ThemePresetGallery />
                </div>
              </motion.article>
            ) : (
              <motion.article key={slide.id} className="ml-tour__card ml-tour__card--feature" {...cardMotion}>
                <div className="ml-tour__copy">
                  <span className="ml-tour__icon">
                    <Icon icon={slide.icon} variant="action" />
                  </span>
                  <Typography.Text className="ml-tour__eyebrow">
                    {t(`tour.features.${slide.id}.eyebrow`)}
                  </Typography.Text>
                  <Typography.Title level={2} className="ml-tour__title">
                    {t(`tour.features.${slide.id}.title`)}
                  </Typography.Title>
                  <Typography.Paragraph className="ml-tour__body">
                    {t(`tour.features.${slide.id}.body`)}
                  </Typography.Paragraph>
                  <ul className="ml-tour__points">
                    {POINTS.map((p) => (
                      <li key={p}>
                        <Icon icon={Check} size={14} />
                        <span>{t(`tour.features.${slide.id}.${p}`)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="ml-tour__visual">
                  <Preview />
                </div>
              </motion.article>
            )}
          </AnimatePresence>
        </div>

        {phase === 'slides' ? (
          <div className="ml-tour__dots" role="tablist" aria-label={t('tour.slidesAria')}>
            {SLIDES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={t(`tour.features.${s.id}.eyebrow`)}
                className={`ml-tour__dot${i === index ? ' is-active' : ''}`}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
        ) : (
          <div className="ml-tour__dots ml-tour__dots--spacer" aria-hidden />
        )}

        <nav className="ml-tour__nav">
          <Button type="text" className="ml-tour__skip" onClick={onFinish}>
            {t('tour.skip')}
          </Button>
          <div className="ml-tour__nav-right">
            {phase === 'language' ? null : (
              <Button
                icon={<Icon icon={ArrowLeft} variant="action" />}
                onClick={() => {
                  if (phase === 'theme') setPhase('language')
                  else if (isFirst) setPhase('theme')
                  else setIndex((i) => Math.max(0, i - 1))
                }}
              >
                {t('tour.back')}
              </Button>
            )}
            <Button
              type="primary"
              size="large"
              icon={<Icon icon={ArrowRight} variant="action" />}
              iconPlacement="end"
              onClick={() => {
                if (phase === 'language') void goToTheme()
                else if (phase === 'theme') goToSlides()
                else if (isLast) onFinish()
                else setIndex((i) => Math.min(SLIDES.length - 1, i + 1))
              }}
            >
              {phase !== 'slides' ? t('tour.continue') : isLast ? t('tour.getStarted') : t('tour.next')}
            </Button>
          </div>
        </nav>
      </div>
    </div>
  )
}
