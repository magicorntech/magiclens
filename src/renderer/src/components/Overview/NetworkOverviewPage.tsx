import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ResourceKind } from '@shared/resourceKinds'
import type { ResourceFocus } from '@shared/types/navigation'
import type { ResourceListItem } from '@shared/types/resource'
import { useResourceList } from '../../queries/useResourceList'
import { LoadingState } from '../ResourceTable/EmptyErrorStates'
import { OverviewPage } from './OverviewPage'
import { OverviewDashboard } from '../Dashboard/OverviewDashboard'
import type { DashboardWidgetDef } from '../Dashboard/dashboardLayout'
import type { WidgetShell } from '../Dashboard/Widget'
import {
  BarsWidget,
  CountTilesWidget,
  KpiStripWidget,
  ResourceListWidget,
  countBy,
  type StatusTone
} from '../Dashboard/commonWidgets'

interface NetworkOverviewPageProps {
  clusterId: string
  isActive: boolean
  onOpenResourceKind: (kind: ResourceKind) => void
  onNavigateToResource: (focus: ResourceFocus, item?: ResourceListItem) => void
}

const NETWORK_KINDS = [
  'Services',
  'Ingresses',
  'NetworkPolicies',
  'EndpointSlices',
  'Endpoints',
  'IngressClasses'
] as const satisfies readonly ResourceKind[]

type NetworkKind = (typeof NETWORK_KINDS)[number]

type NetworkWidgetId = 'health' | 'kinds' | 'serviceTypes' | 'pendingIngresses' | 'emptyEndpoints' | 'ingresses' | 'policyGaps'

const LAYOUT_VERSION = 1

const WIDGETS: readonly DashboardWidgetDef<NetworkWidgetId>[] = [
  { id: 'health', span: 12, min: 6, max: 12 },
  { id: 'kinds', span: 8, min: 4, max: 12 },
  { id: 'serviceTypes', span: 4, min: 3, max: 12 },
  { id: 'pendingIngresses', span: 6, min: 4, max: 12 },
  { id: 'emptyEndpoints', span: 6, min: 4, max: 12 },
  { id: 'ingresses', span: 6, min: 4, max: 12 },
  { id: 'policyGaps', span: 6, min: 3, max: 12 }
]

function itemsOf(data: { items: ResourceListItem[] } | { error: string } | undefined): ResourceListItem[] {
  return data && !('error' in data) ? data.items : []
}

const keyOf = (item: ResourceListItem): string => `${item.namespace}/${item.name}`

export function NetworkOverviewPage({
  clusterId,
  isActive,
  onOpenResourceKind,
  onNavigateToResource
}: NetworkOverviewPageProps): React.JSX.Element {
  const { t } = useTranslation()

  const svc = useResourceList(clusterId, 'ALL', 'Services', isActive)
  const ing = useResourceList(clusterId, 'ALL', 'Ingresses', isActive)
  const np = useResourceList(clusterId, 'ALL', 'NetworkPolicies', isActive)
  const eps = useResourceList(clusterId, 'ALL', 'EndpointSlices', isActive)
  const ep = useResourceList(clusterId, 'ALL', 'Endpoints', isActive)
  const ic = useResourceList(clusterId, 'ALL', 'IngressClasses', isActive)

  const byKind = useMemo(
    (): Record<NetworkKind, ResourceListItem[]> => ({
      Services: itemsOf(svc.data),
      Ingresses: itemsOf(ing.data),
      NetworkPolicies: itemsOf(np.data),
      EndpointSlices: itemsOf(eps.data),
      Endpoints: itemsOf(ep.data),
      IngressClasses: itemsOf(ic.data)
    }),
    [svc.data, ing.data, np.data, eps.data, ep.data, ic.data]
  )

  const loading = svc.isLoading || ing.isLoading || np.isLoading || eps.isLoading || ep.isLoading

  const serviceTypes = useMemo(() => countBy(byKind.Services, (s) => s.columns.type ?? 'ClusterIP'), [byKind.Services])
  const pendingIngresses = useMemo(() => byKind.Ingresses.filter((i) => i.statusText === 'Pending'), [byKind.Ingresses])

  // Only Endpoints that back a selector Service count as empty: ExternalName services never get
  // addresses, so listing them would be noise.
  const emptyEndpoints = useMemo(() => {
    const backed = new Set(byKind.Services.filter((s) => s.columns.type !== 'ExternalName').map(keyOf))
    return byKind.Endpoints.filter((e) => e.statusText === 'NoAddresses' && (backed.size === 0 || backed.has(keyOf(e))))
  }, [byKind.Services, byKind.Endpoints])

  // Namespaces that run Services but have no NetworkPolicy at all: everything there accepts any traffic.
  const policyGaps = useMemo(() => {
    const covered = new Set(byKind.NetworkPolicies.map((p) => p.namespace))
    return countBy(
      byKind.Services.filter((s) => s.namespace && !covered.has(s.namespace)),
      (s) => s.namespace,
      12
    )
  }, [byKind.Services, byKind.NetworkPolicies])

  if (loading && NETWORK_KINDS.every((k) => byKind[k].length === 0)) return <LoadingState />

  const navigate = (kind: ResourceKind, item: ResourceListItem) => (): void =>
    onNavigateToResource({ kind, namespace: item.namespace, name: item.name }, item)
  const servicesOfType = (type: string): number => serviceTypes.find((r) => r.label === type)?.count ?? 0

  function renderWidget(id: NetworkWidgetId, shell: WidgetShell): React.ReactNode {
    switch (id) {
      case 'health': {
        const issues = pendingIngresses.length + emptyEndpoints.length
        const tone: StatusTone = issues ? 'warning' : 'success'
        const reasons = [
          pendingIngresses.length ? t('networkOverview.widgets.pendingCount', { count: pendingIngresses.length }) : '',
          emptyEndpoints.length ? t('networkOverview.widgets.emptyCount', { count: emptyEndpoints.length }) : ''
        ].filter(Boolean)
        const activeIngresses = byKind.Ingresses.length - pendingIngresses.length
        const withAddresses = byKind.Endpoints.length - byKind.Endpoints.filter((e) => e.statusText === 'NoAddresses').length
        return (
          <KpiStripWidget
            shell={shell}
            status={{
              label: t('workloadsOverview.widgets.status'),
              tone,
              headline: tone === 'success' ? t('networkOverview.widgets.allGood') : t('workloadsOverview.widgets.needsAttention'),
              sub: reasons.length ? reasons.join(' · ') : t('networkOverview.widgets.nothingPending')
            }}
            tiles={[
              {
                key: 'svc',
                label: t('networkOverview.kinds.Services'),
                value: byKind.Services.length,
                sub: t('networkOverview.widgets.servicesSub', {
                  cip: servicesOfType('ClusterIP'),
                  lb: servicesOfType('LoadBalancer'),
                  np: servicesOfType('NodePort')
                }),
                onClick: () => onOpenResourceKind('Services')
              },
              {
                key: 'ing',
                label: t('networkOverview.kinds.Ingresses'),
                value: byKind.Ingresses.length,
                warn: pendingIngresses.length > 0,
                segments: [
                  { key: 'active', tone: 'running', count: activeIngresses, label: t('networkOverview.widgets.active') },
                  { key: 'pending', tone: 'pending', count: pendingIngresses.length, label: t('networkOverview.widgets.pending') }
                ],
                onClick: () => onOpenResourceKind('Ingresses')
              },
              {
                key: 'ep',
                label: t('networkOverview.kinds.Endpoints'),
                value: byKind.Endpoints.length,
                warn: emptyEndpoints.length > 0,
                segments: [
                  { key: 'ok', tone: 'running', count: withAddresses, label: t('networkOverview.widgets.withAddresses') },
                  {
                    key: 'empty',
                    tone: 'warning',
                    count: byKind.Endpoints.length - withAddresses,
                    label: t('networkOverview.widgets.empty')
                  }
                ],
                onClick: () => onOpenResourceKind('Endpoints')
              },
              {
                key: 'np',
                label: t('networkOverview.kinds.NetworkPolicies'),
                value: byKind.NetworkPolicies.length,
                sub: policyGaps.length
                  ? t('networkOverview.widgets.gapsSub', { count: policyGaps.length })
                  : t('networkOverview.widgets.noGaps'),
                onClick: () => onOpenResourceKind('NetworkPolicies')
              },
              {
                key: 'ic',
                label: t('networkOverview.kinds.IngressClasses'),
                value: byKind.IngressClasses.length,
                mono: true,
                sub: byKind.IngressClasses.map((c) => c.name).join(', ') || '—',
                onClick: () => onOpenResourceKind('IngressClasses')
              }
            ]}
          />
        )
      }
      case 'kinds':
        return (
          <CountTilesWidget
            shell={shell}
            hint={t('networkOverview.widgets.kindsHint')}
            tiles={NETWORK_KINDS.map((kind) => {
              const bad = kind === 'Ingresses' ? pendingIngresses.length : kind === 'Endpoints' ? emptyEndpoints.length : 0
              return {
                key: kind,
                label: t(`networkOverview.kinds.${kind}`),
                count: byKind[kind].length,
                bad,
                meta: bad
                  ? kind === 'Ingresses'
                    ? t('networkOverview.widgets.pendingCount', { count: bad })
                    : t('networkOverview.widgets.emptyCount', { count: bad })
                  : byKind[kind].length
                    ? t('configOverview.widgets.inUse')
                    : t('configOverview.widgets.none'),
                onClick: () => onOpenResourceKind(kind)
              }
            })}
          />
        )
      case 'serviceTypes':
        return (
          <BarsWidget
            shell={shell}
            mono={false}
            empty={t('networkOverview.noServices')}
            rows={serviceTypes.map((r) => ({ key: r.label, label: r.label, value: r.count }))}
          />
        )
      case 'pendingIngresses':
        return (
          <ResourceListWidget
            shell={shell}
            hint={t('networkOverview.widgets.pendingHint')}
            chip="warn"
            empty={t('networkOverview.noPendingIngresses')}
            rows={pendingIngresses.map((item) => ({
              key: item.id,
              namespace: item.namespace,
              name: item.name,
              meta: item.columns.hosts !== '-' ? item.columns.hosts : undefined,
              badge: { label: t('networkOverview.widgets.pendingBadge'), variant: 'pending' },
              onClick: navigate('Ingresses', item)
            }))}
          />
        )
      case 'emptyEndpoints':
        return (
          <ResourceListWidget
            shell={shell}
            hint={t('networkOverview.widgets.emptyHint')}
            chip="warn"
            empty={t('networkOverview.noEmptyEndpoints')}
            rows={emptyEndpoints.map((item) => ({
              key: item.id,
              namespace: item.namespace,
              name: item.name,
              badge: { label: t('networkOverview.widgets.noAddressesBadge'), variant: 'warning' },
              onClick: navigate('Endpoints', item)
            }))}
          />
        )
      case 'ingresses':
        return (
          <ResourceListWidget
            shell={shell}
            chip="neutral"
            empty={t('networkOverview.widgets.noIngresses')}
            rows={byKind.Ingresses.map((item) => ({
              key: item.id,
              tag: item.columns.ingressClass && item.columns.ingressClass !== '-' ? item.columns.ingressClass : undefined,
              namespace: item.namespace,
              name: item.columns.hosts && item.columns.hosts !== '-' ? item.columns.hosts : item.name,
              meta: item.columns.tlsHosts ? 'TLS' : undefined,
              badge:
                item.statusText === 'Pending'
                  ? { label: t('networkOverview.widgets.pendingBadge'), variant: 'pending' }
                  : { label: t('networkOverview.widgets.activeBadge'), variant: 'running' },
              onClick: navigate('Ingresses', item)
            }))}
          />
        )
      case 'policyGaps':
        return (
          <BarsWidget
            shell={shell}
            hint={t('networkOverview.widgets.gapsHint')}
            empty={t('networkOverview.widgets.noGaps')}
            rows={policyGaps.map((r) => ({
              key: r.label,
              label: r.label,
              value: r.count,
              display: t('networkOverview.widgets.servicesCount', { count: r.count })
            }))}
          />
        )
    }
  }

  return (
    <OverviewPage>
      <OverviewDashboard
        pageId="networkOverview"
        widgets={WIDGETS}
        version={LAYOUT_VERSION}
        titleOf={(id) => t(`networkOverview.widgetTitles.${id}`)}
        render={renderWidget}
      />
    </OverviewPage>
  )
}
