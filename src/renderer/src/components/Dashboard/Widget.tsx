import type { ReactNode } from 'react'
import { Button, Dropdown, Tooltip } from 'antd'
import type { MenuProps } from 'antd'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, EyeOff, GripVertical, MoreHorizontal } from 'lucide-react'
import { Icon } from '../ui/Icon'
import { spanLabel, useWidgetDrag } from './WidgetGrid'

/** What every widget needs to draw its card: title, size limits and the layout callbacks. */
export interface WidgetShell {
  title: string
  spans: readonly number[]
  minSpan: number
  maxSpan: number
  onResize: (span: number) => void
  onHide: () => void
}

interface WidgetProps {
  title: string
  /** A sentence under the title: what the numbers mean or how to read the chart. Wraps to two lines. */
  hint?: string
  /** Headline figure or status on the right of the header. */
  stat?: ReactNode
  /** Small controls (range switch, sort) between the stat and the menu. */
  extra?: ReactNode
  spans: readonly number[]
  minSpan: number
  maxSpan: number
  onResize: (span: number) => void
  onHide: () => void
  /** Body without inner padding (tables, lists that run edge to edge). */
  flush?: boolean
  /** The body shows the previous answer while a new one loads. */
  busy?: boolean
  className?: string
  children: ReactNode
}

/** The card every dashboard widget sits in: drag handle, title, controls, menu, resize edge. */
export function Widget({
  title,
  hint,
  stat,
  extra,
  spans,
  minSpan,
  maxSpan,
  onResize,
  onHide,
  flush,
  busy,
  className,
  children
}: WidgetProps): React.JSX.Element {
  const { t } = useTranslation()
  const drag = useWidgetDrag()
  const span = drag?.span ?? maxSpan
  const sizes = spans.filter((s) => s >= minSpan && s <= maxSpan)

  const menu: MenuProps = {
    items: [
      {
        type: 'group',
        key: 'size',
        label: t('dashboard.size'),
        children: sizes.map((s) => ({
          key: `span-${s}`,
          label: (
            <span className="ml-widget__size-option">
              <span>{t(`dashboard.span${s}`)}</span>
              <span className="ml-widget__size-frac">{spanLabel(s)}</span>
            </span>
          ),
          icon: s === span ? <Icon icon={Check} variant="micro" /> : <span className="ml-widget__menu-spacer" />
        }))
      },
      { type: 'divider' },
      { key: 'hide', label: t('dashboard.hide'), icon: <Icon icon={EyeOff} variant="micro" /> }
    ],
    onClick: ({ key }) => {
      if (key === 'hide') onHide()
      else if (key.startsWith('span-')) onResize(Number(key.slice(5)))
    }
  }

  return (
    <section className={`ml-widget${flush ? ' ml-widget--flush' : ''}${className ? ` ${className}` : ''}`} aria-label={title}>
      <header className="ml-widget__head">
        {drag ? (
          <Tooltip title={t('dashboard.dragHint')} mouseEnterDelay={0.6}>
            <button
              type="button"
              className="ml-widget__grip"
              aria-label={t('dashboard.move', { title })}
              aria-roledescription={t('dashboard.draggable')}
              {...drag.gripProps}
            >
              <Icon icon={GripVertical} variant="micro" />
            </button>
          </Tooltip>
        ) : null}
        <div className="ml-widget__titles">
          <h3 className="ml-widget__title">{title}</h3>
          {/* The title attribute carries the whole sentence when two lines are not enough. */}
          {hint ? (
            <p className="ml-widget__hint" title={hint}>
              {hint}
            </p>
          ) : null}
        </div>
        <div className="ml-widget__tools">
          {extra}
          {stat !== undefined && stat !== null ? <span className="ml-widget__stat">{stat}</span> : null}
          <Dropdown menu={menu} trigger={['click']} placement="bottomRight">
            <button type="button" className="ml-widget__menu" aria-label={t('dashboard.options', { title })}>
              <Icon icon={MoreHorizontal} variant="micro" />
            </button>
          </Dropdown>
        </div>
      </header>
      <div className="ml-widget__body" aria-busy={busy || undefined}>
        {children}
      </div>
      {/* Pointer-only edge. Keyboard and screen-reader users resize from the handle (Shift+arrows)
          or the Width group of the menu, so this is kept out of the accessibility tree. */}
      {drag ? <span className="ml-widget__resize" aria-hidden {...drag.resizeProps} /> : null}
    </section>
  )
}

/** Quiet one-line placeholder for a widget whose data isn't there (no metrics, no Prometheus). */
export function WidgetEmpty({ children }: { children: ReactNode }): React.JSX.Element {
  return <p className="ml-widget__empty">{children}</p>
}

/**
 * Stand-in for a body that is still loading: blocks as tall as what replaces them, so the grid
 * does not jump when the data arrives. `blocks` are heights in px, one per block, side by side
 * when `columns` is set.
 */
export function WidgetSkeleton({ blocks, columns }: { blocks: readonly number[]; columns?: boolean }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className={`ml-widget__skeleton${columns ? ' ml-widget__skeleton--columns' : ''}`} role="status">
      <span className="ml-sr-only">{t('dashboard.loading')}</span>
      {blocks.map((height, i) => (
        <span key={i} className="ml-skeleton-row" style={{ height }} aria-hidden />
      ))}
    </div>
  )
}

/**
 * A widget whose data could not be loaded: what failed, the raw reason, and a way to try again.
 * Never leave a skeleton up for a query that has already failed.
 */
export function WidgetError({
  message,
  detail,
  onRetry,
  retrying
}: {
  message: string
  /** Raw error from the cluster or the data source, shown in mono. */
  detail?: string
  onRetry?: () => void
  retrying?: boolean
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="ml-widget__error">
      <span className="ml-widget__error-icon">
        <Icon icon={AlertTriangle} variant="action" />
      </span>
      <div className="ml-widget__error-text">
        <p className="ml-widget__error-title">{message}</p>
        {detail ? <p className="ml-widget__error-detail">{detail}</p> : null}
      </div>
      {onRetry ? (
        <Button size="small" onClick={onRetry} loading={retrying}>
          {t('dashboard.retry')}
        </Button>
      ) : null}
    </div>
  )
}
