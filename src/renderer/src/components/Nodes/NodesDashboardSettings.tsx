import { useRef } from 'react'
import { Select, Switch, Tooltip } from 'antd'
import { GripVertical } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NODES_DASHBOARD_SPAN_LIMITS, type NodesDashboardSectionId } from '@shared/types/nodesDashboard'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { TABLE_PAGE_SIZE_OPTIONS, useTablePageSizeStore } from '../../stores/tablePageSizeStore'
import { Icon } from '../ui/Icon'
import { spanLabel } from '../Dashboard/WidgetGrid'

export function NodesDashboardSettings(): React.JSX.Element {
  const { t } = useTranslation()
  const prefs = useDisplaySettingsStore((s) => s.nodesDashboard)
  const toggleSection = useDisplaySettingsStore((s) => s.toggleNodesDashboardSection)
  const reorderSections = useDisplaySettingsStore((s) => s.reorderNodesDashboardSections)
  const cycleWidth = useDisplaySettingsStore((s) => s.cycleNodesDashboardSectionWidth)
  const nodesPageSize = useTablePageSizeStore((s) => s.nodesPageSize)
  const setNodesPageSize = useTablePageSizeStore((s) => s.setNodesPageSize)
  const dragIdRef = useRef<NodesDashboardSectionId | null>(null)

  return (
    <div className="ml-nodes-dashboard-settings">
      <p className="ml-nodes-dashboard-settings__hint">{t('settings.display.nodesChooser')}</p>
      <ul className="ml-nodes-dashboard-settings-list">
        {prefs.order.map((id) => (
          <li
            key={id}
            className="ml-nodes-dashboard-settings-item"
            draggable
            onDragStart={() => {
              dragIdRef.current = id
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const from = dragIdRef.current
              dragIdRef.current = null
              if (from) void reorderSections(from, id)
            }}
          >
            <Icon icon={GripVertical} variant="micro" className="ml-nodes-dashboard-settings-grip" />
            <span className="ml-nodes-dashboard-settings-label">
              {t(`settings.nodesSections.${id}`)}
            </span>
            {NODES_DASHBOARD_SPAN_LIMITS[id].min >= NODES_DASHBOARD_SPAN_LIMITS[id].max ? null : (
              <Tooltip title={t('settings.display.nodesWidthCycle', { size: t(`dashboard.span${prefs.span[id]}`) })}>
                <button
                  type="button"
                  className="ml-nodes-dashboard-settings-width"
                  aria-label={t('settings.display.nodesWidthCycle', { size: t(`dashboard.span${prefs.span[id]}`) })}
                  onClick={() => void cycleWidth(id)}
                >
                  <span className="ml-nodes-dashboard-settings-frac">{spanLabel(prefs.span[id])}</span>
                </button>
              </Tooltip>
            )}
            <Switch
              size="small"
              checked={prefs.visible[id]}
              onChange={() => void toggleSection(id)}
            />
          </li>
        ))}
      </ul>
      <div className="ml-nodes-dashboard-settings-rows">
        <div className="ml-nodes-dashboard-settings-rows__text">
          <span id="ml-nodes-table-rows-label" className="ml-nodes-dashboard-settings-label">
            {t('settings.display.nodesTableRows')}
          </span>
          <span className="ml-nodes-dashboard-settings-rows__hint">{t('settings.display.nodesTableRowsHint')}</span>
        </div>
        <Select
          aria-labelledby="ml-nodes-table-rows-label"
          value={nodesPageSize}
          onChange={setNodesPageSize}
          options={TABLE_PAGE_SIZE_OPTIONS.map((size) => ({ value: Number(size), label: size }))}
          style={{ width: 96 }}
        />
      </div>
    </div>
  )
}
