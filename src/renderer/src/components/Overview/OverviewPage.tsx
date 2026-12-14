import type { ReactNode } from 'react'
import { SlidingNumber } from '../ui/motion/primitives'

export function OverviewPage({
  title,
  subtitle,
  actions,
  children
}: {
  title?: string
  subtitle?: string
  actions?: ReactNode
  children: ReactNode
}): React.JSX.Element {
  const showHeader = Boolean(title || subtitle || actions)
  return (
    <div className="ml-overview-page">
      {showHeader ? (
        <header className="ml-overview-page__header">
          <div>
            {title ? <h2 className="ml-overview-page__title">{title}</h2> : null}
            {subtitle ? <p className="ml-overview-page__subtitle">{subtitle}</p> : null}
          </div>
          {actions ? <div className="ml-overview-page__actions">{actions}</div> : null}
        </header>
      ) : null}
      <div className="ml-overview-page__body">{children}</div>
    </div>
  )
}

export function OverviewGrid({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className="ml-overview-grid">{children}</div>
}

export function OverviewStat({
  label,
  value,
  hint,
  tone,
  onClick
}: {
  label: string
  value: ReactNode
  hint?: string
  tone?: 'ok' | 'warn' | 'error' | 'neutral'
  onClick?: () => void
}): React.JSX.Element {
  if (typeof value === 'number' && Number.isFinite(value)) value = <SlidingNumber value={value} />
  if (onClick) {
    return (
      <button type="button" className={`ml-overview-stat ml-overview-stat--clickable${tone ? ` ml-overview-stat--${tone}` : ''}`} onClick={onClick}>
        <span className="ml-overview-stat__label">{label}</span>
        <span className="ml-overview-stat__value">{value}</span>
        {hint ? <span className="ml-overview-stat__hint">{hint}</span> : null}
      </button>
    )
  }
  return (
    <div className={`ml-overview-stat${tone ? ` ml-overview-stat--${tone}` : ''}`}>
      <span className="ml-overview-stat__label">{label}</span>
      <span className="ml-overview-stat__value">{value}</span>
      {hint ? <span className="ml-overview-stat__hint">{hint}</span> : null}
    </div>
  )
}
