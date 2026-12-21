import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Icon } from './Icon'
import { MotionDiv, scaleIn } from './Motion'
import './resourceUsageCard.css'

interface ResourceUsageCardProps {
  icon: LucideIcon
  label: string
  percent?: number
  usage: string
  capacity: string
  unavailable?: boolean
  /** Big reading in place of the percentage (e.g. "754 MiB" when there is no ceiling). */
  valueText?: ReactNode
  /** Replaces the "used / total" line. */
  foot?: ReactNode
  /** 'neutral' keeps the brand color past the thresholds (a request is not a ceiling). */
  tone?: 'auto' | 'neutral'
  /** Which metric this reads: the meter takes that metric's chart series color (CPU = series 1, Memory = series 2). */
  metric?: 'cpu' | 'memory' | 'pods'
}

/** Where a usage meter turns warning, then danger. The tick marks the "worth a look" line. */
const WARN_AT = 75
const HOT_AT = 90
const TICK_AT = 85

/** One usage figure: big percentage, a meter in the metric's series color (status tone past thresholds), used of total. */
export function ResourceUsageCard({
  icon,
  label,
  percent,
  usage,
  capacity,
  unavailable,
  valueText,
  foot,
  tone: toneMode = 'auto',
  metric
}: ResourceUsageCardProps): React.JSX.Element {
  const { t } = useTranslation()
  const value = unavailable || percent === undefined ? undefined : Math.min(100, Math.max(0, percent))
  const tone = value === undefined || toneMode === 'neutral' ? '' : value >= HOT_AT ? ' is-hot' : value >= WARN_AT ? ' is-warn' : ''

  return (
    <MotionDiv className={`ml-usage-card${metric ? ` ml-usage-card--${metric}` : ''}${tone}`} {...scaleIn}>
      <div className="ml-usage-card__head">
        <span className="ml-usage-card__icon">
          <Icon icon={icon} size={14} />
        </span>
        <span className="ml-usage-card__label">{label}</span>
        <span className="ml-usage-card__value">
          {valueText !== undefined ? (
            valueText
          ) : (
            <>
              {value === undefined ? '—' : Math.round(value)}
              {value === undefined ? null : <small>%</small>}
            </>
          )}
        </span>
      </div>
      <div
        className="ml-usage-card__meter"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value === undefined ? undefined : Math.round(value)}
      >
        {value !== undefined ? (
          // A sliver stays visible at 1-2% so a quiet cluster still shows a reading.
          <span className="ml-usage-card__fill" style={{ width: value > 0 ? `max(${value}%, 4px)` : 0 }} />
        ) : null}
        {toneMode === 'auto' ? (
          <span className="ml-usage-card__tick" style={{ left: `${TICK_AT}%` }} aria-hidden />
        ) : null}
      </div>
      <span className="ml-usage-card__foot">
        {foot !== undefined ? (
          foot
        ) : unavailable ? (
          t('nodesOverview.usage.unavailable')
        ) : (
          <>
            <strong>{usage}</strong> {t('nodesOverview.usage.of', { capacity })}
          </>
        )}
      </span>
    </MotionDiv>
  )
}
