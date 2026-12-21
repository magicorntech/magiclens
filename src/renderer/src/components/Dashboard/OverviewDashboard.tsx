import type { ReactNode } from 'react'
import { DashboardView } from './DashboardView'
import { useDashboardLayout, type DashboardWidgetDef } from './dashboardLayout'
import type { WidgetShell } from './Widget'

/**
 * A whole dashboard page body from a widget list: layout stored on this machine under `pageId`,
 * drag, resize, hide, add back and reset. Pages only say which widgets exist and how to draw them.
 */
export function OverviewDashboard<Id extends string>({
  pageId,
  widgets,
  version,
  titleOf,
  render
}: {
  pageId: string
  widgets: readonly DashboardWidgetDef<Id>[]
  version: number
  titleOf: (id: Id) => string
  render: (id: Id, shell: WidgetShell) => ReactNode
}): React.JSX.Element {
  const dash = useDashboardLayout(pageId, widgets, version)
  const byId = new Map<string, DashboardWidgetDef<Id>>(widgets.map((w) => [w.id, w]))
  const order = dash.layout.order.filter((id) => byId.has(id)) as Id[]
  return (
    <DashboardView
      widgets={order
        .filter((id) => dash.layout.visible[id])
        .map((id) => ({
          id,
          title: titleOf(id),
          span: dash.layout.span[id],
          min: byId.get(id)!.min,
          max: byId.get(id)!.max,
          render: (shell) => render(id, shell)
        }))}
      hidden={order.filter((id) => !dash.layout.visible[id]).map((id) => ({ id, title: titleOf(id) }))}
      isDefault={dash.isDefault}
      onReorder={dash.reorder}
      onResize={dash.resize}
      onHide={dash.hide}
      onShow={dash.show}
      onReset={dash.reset}
    />
  )
}
