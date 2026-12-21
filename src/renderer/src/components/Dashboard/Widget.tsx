import type { ReactNode } from 'react'
import { Dropdown, Tooltip } from 'antd'
import type { MenuProps } from 'antd'
import { useTranslation } from 'react-i18next'
import { Check, EyeOff, GripVertical, MoreHorizontal } from 'lucide-react'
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
  /** One short line under the title: what the numbers mean or how to read the chart. */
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
          {hint ? <p className="ml-widget__hint">{hint}</p> : null}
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
      <div className="ml-widget__body">{children}</div>
      {drag ? (
        <span
          className="ml-widget__resize"
          role="separator"
          aria-orientation="vertical"
          aria-label={t('dashboard.resize', { title })}
          {...drag.resizeProps}
        />
      ) : null}
    </section>
  )
}

/** Quiet one-line placeholder for a widget whose data isn't there (no metrics, no Prometheus). */
export function WidgetEmpty({ children }: { children: ReactNode }): React.JSX.Element {
  return <p className="ml-widget__empty">{children}</p>
}
