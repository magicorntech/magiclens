import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, Dropdown } from 'antd'
import { useTranslation } from 'react-i18next'
import { LayoutGrid, Plus, RotateCcw } from 'lucide-react'
import { Icon } from '../ui/Icon'
import { EmptyState } from '../ResourceTable/EmptyErrorStates'
import { WidgetGrid, type WidgetGridItem } from './WidgetGrid'
import { DASHBOARD_SPANS } from './dashboardLayout'
import type { WidgetShell } from './Widget'

export interface DashboardViewWidget {
  id: string
  title: string
  span: number
  min: number
  max: number
  render: (shell: WidgetShell) => ReactNode
}

interface DashboardViewProps {
  /** Visible widgets in their order. */
  widgets: DashboardViewWidget[]
  /** Hidden widgets, offered under "Add widget". */
  hidden: Array<{ id: string; title: string }>
  isDefault: boolean
  onReorder: (visibleIds: string[]) => void
  onResize: (id: string, span: number) => void
  onHide: (id: string) => void
  onShow: (id: string) => void
  onReset: () => void
}

/** A dashboard page body: the bar (hint, Add widget, Reset layout) over the draggable widget grid. */
export function DashboardView({
  widgets,
  hidden,
  isDefault,
  onReorder,
  onResize,
  onHide,
  onShow,
  onReset
}: DashboardViewProps): React.JSX.Element {
  const { t } = useTranslation()
  const [announcement, setAnnouncement] = useState('')

  const labels = useMemo(
    () => ({
      moved: (title: string, position: number, total: number) => t('dashboard.moved', { title, position, total }),
      resized: (title: string, span: number) => t('dashboard.resized', { title, size: t(`dashboard.span${span}`) })
    }),
    [t]
  )

  const items: WidgetGridItem[] = widgets.map((w) => ({
    id: w.id,
    span: w.span,
    minSpan: w.min,
    maxSpan: w.max,
    title: w.title,
    content: w.render({
      title: w.title,
      spans: DASHBOARD_SPANS,
      minSpan: w.min,
      maxSpan: w.max,
      onResize: (span) => onResize(w.id, span),
      onHide: () => {
        onHide(w.id)
        setAnnouncement(t('dashboard.hidden', { title: w.title }))
      }
    })
  }))

  return (
    <div className="ml-dash">
      <div className="ml-dash__bar">
        <span className="ml-dash__hint">
          <Icon icon={LayoutGrid} variant="micro" />
          {t('dashboard.barHint')}
        </span>
        <div className="ml-dash__actions">
          <Dropdown
            trigger={['click']}
            placement="bottomRight"
            disabled={hidden.length === 0}
            menu={{ items: hidden.map((h) => ({ key: h.id, label: h.title })), onClick: ({ key }) => onShow(key) }}
          >
            <Button size="small" icon={<Icon icon={Plus} variant="micro" />} disabled={hidden.length === 0}>
              {hidden.length > 0 ? t('dashboard.addWidgetCount', { count: hidden.length }) : t('dashboard.addWidget')}
            </Button>
          </Dropdown>
          <Button size="small" icon={<Icon icon={RotateCcw} variant="micro" />} onClick={onReset} disabled={isDefault}>
            {t('dashboard.reset')}
          </Button>
        </div>
      </div>
      {items.length === 0 ? (
        <EmptyState title={t('dashboard.allHiddenTitle')} description={t('dashboard.allHidden')} />
      ) : (
        <WidgetGrid
          items={items}
          spans={DASHBOARD_SPANS}
          onReorder={onReorder}
          onResize={onResize}
          announce={setAnnouncement}
          labels={labels}
        />
      )}
      <div className="ml-sr-only" aria-live="polite">
        {announcement}
      </div>
    </div>
  )
}
