import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ResourceKind } from '@shared/resourceKinds'
import type { ResourceFocus } from '@shared/types/navigation'
import type { ResourceListItem } from '@shared/types/resource'
import { TLS_CERT_WARN_DAYS } from '@shared/types/tlsCerts'
import { useClusterStore } from '../../stores/clusterStore'
import { useResourceList } from '../../queries/useResourceList'
import { useTlsCerts } from '../../queries/useTlsCerts'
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

interface ConfigOverviewPageProps {
  clusterId: string
  isActive: boolean
  onOpenResourceKind: (kind: ResourceKind) => void
  onNavigateToResource: (focus: ResourceFocus, item?: ResourceListItem) => void
}

const CONFIG_KINDS = [
  'ConfigMaps',
  'Secrets',
  'ResourceQuotas',
  'LimitRanges',
  'HorizontalPodAutoscalers',
  'PodDisruptionBudgets',
  'PriorityClasses',
  'RuntimeClasses',
  'Leases',
  'MutatingWebhookConfigurations',
  'ValidatingWebhookConfigurations'
] as const satisfies readonly ResourceKind[]

type ConfigKind = (typeof CONFIG_KINDS)[number]

type ConfigWidgetId = 'health' | 'kinds' | 'certs' | 'hpas' | 'pdbs' | 'secretTypes' | 'quotas'

const LAYOUT_VERSION = 1

const WIDGETS: readonly DashboardWidgetDef<ConfigWidgetId>[] = [
  { id: 'health', span: 12, min: 6, max: 12 },
  { id: 'kinds', span: 8, min: 4, max: 12 },
  { id: 'certs', span: 4, min: 3, max: 12 },
  { id: 'hpas', span: 6, min: 4, max: 12 },
  { id: 'pdbs', span: 6, min: 4, max: 12 },
  { id: 'secretTypes', span: 6, min: 3, max: 12 },
  { id: 'quotas', span: 6, min: 3, max: 12 }
]

function itemsOf(data: { items: ResourceListItem[] } | { error: string } | undefined): ResourceListItem[] {
  return data && !('error' in data) ? data.items : []
}

/** A disruption budget that allows no evictions right now: node drains wait on it. */
function blocksDrains(pdb: ResourceListItem): boolean {
  return pdb.columns.allowedDisruptions === '0'
}

export function ConfigOverviewPage({
  clusterId,
  isActive,
  onOpenResourceKind,
  onNavigateToResource
}: ConfigOverviewPageProps): React.JSX.Element {
  const { t } = useTranslation()
  const openVirtualPage = useClusterStore((s) => s.openVirtualPage)

  const cm = useResourceList(clusterId, 'ALL', 'ConfigMaps', isActive)
  const sec = useResourceList(clusterId, 'ALL', 'Secrets', isActive)
  const rq = useResourceList(clusterId, 'ALL', 'ResourceQuotas', isActive)
  const lr = useResourceList(clusterId, 'ALL', 'LimitRanges', isActive)
  const hpa = useResourceList(clusterId, 'ALL', 'HorizontalPodAutoscalers', isActive)
  const pdb = useResourceList(clusterId, 'ALL', 'PodDisruptionBudgets', isActive)
  const pc = useResourceList(clusterId, 'ALL', 'PriorityClasses', isActive)
  const rc = useResourceList(clusterId, 'ALL', 'RuntimeClasses', isActive)
  const leases = useResourceList(clusterId, 'ALL', 'Leases', isActive)
  const mwh = useResourceList(clusterId, 'ALL', 'MutatingWebhookConfigurations', isActive)
  const vwh = useResourceList(clusterId, 'ALL', 'ValidatingWebhookConfigurations', isActive)

  const byKind = useMemo(
    (): Record<ConfigKind, ResourceListItem[]> => ({
      ConfigMaps: itemsOf(cm.data),
      Secrets: itemsOf(sec.data),
      ResourceQuotas: itemsOf(rq.data),
      LimitRanges: itemsOf(lr.data),
      HorizontalPodAutoscalers: itemsOf(hpa.data),
      PodDisruptionBudgets: itemsOf(pdb.data),
      PriorityClasses: itemsOf(pc.data),
      RuntimeClasses: itemsOf(rc.data),
      Leases: itemsOf(leases.data),
      MutatingWebhookConfigurations: itemsOf(mwh.data),
      ValidatingWebhookConfigurations: itemsOf(vwh.data)
    }),
    [cm.data, sec.data, rq.data, lr.data, hpa.data, pdb.data, pc.data, rc.data, leases.data, mwh.data, vwh.data]
  )

  const loading = cm.isLoading || sec.isLoading || rq.isLoading || lr.isLoading || hpa.isLoading || pdb.isLoading

  const { items: tlsCerts } = useTlsCerts(clusterId, isActive)
  const certs = useMemo(() => {
    const expired = tlsCerts.filter((c) => c.status === 'expired')
    const expiring = tlsCerts
      .filter((c) => c.status === 'expiring')
      .sort((a, b) => (a.daysRemaining ?? 0) - (b.daysRemaining ?? 0))
    return { expired, expiring, attention: [...expired, ...expiring] }
  }, [tlsCerts])

  const hpas = useMemo(
    () => [...byKind.HorizontalPodAutoscalers].sort((a, b) => Number(a.statusText === 'Stable') - Number(b.statusText === 'Stable')),
    [byKind.HorizontalPodAutoscalers]
  )
  const pdbs = useMemo(
    () => [...byKind.PodDisruptionBudgets].sort((a, b) => Number(blocksDrains(b)) - Number(blocksDrains(a))),
    [byKind.PodDisruptionBudgets]
  )
  const blockingPdbs = pdbs.filter(blocksDrains).length
  const scalingHpas = hpas.filter((h) => h.statusText !== 'Stable').length

  if (loading && CONFIG_KINDS.every((k) => byKind[k].length === 0)) return <LoadingState />

  const navigate = (kind: ResourceKind, item: ResourceListItem) => (): void =>
    onNavigateToResource({ kind, namespace: item.namespace, name: item.name }, item)
  const openCerts = (): void => openVirtualPage(clusterId, 'tlsCerts')

  function renderWidget(id: ConfigWidgetId, shell: WidgetShell): React.ReactNode {
    switch (id) {
      case 'health': {
        const tone: StatusTone = certs.expired.length ? 'danger' : certs.expiring.length || blockingPdbs ? 'warning' : 'success'
        const reasons = [
          certs.expired.length ? t('configOverview.widgets.certsExpired', { count: certs.expired.length }) : '',
          certs.expiring.length ? t('configOverview.widgets.certsExpiring', { count: certs.expiring.length }) : '',
          blockingPdbs ? t('configOverview.widgets.pdbsBlocking', { count: blockingPdbs }) : ''
        ].filter(Boolean)
        const okCerts = tlsCerts.length - certs.attention.length
        return (
          <KpiStripWidget
            shell={shell}
            status={{
              label: t('workloadsOverview.widgets.status'),
              tone,
              headline: tone === 'success' ? t('configOverview.widgets.allGood') : t('workloadsOverview.widgets.needsAttention'),
              sub: reasons.length ? reasons.join(' · ') : t('configOverview.widgets.nothingPending')
            }}
            tiles={[
              {
                key: 'data',
                label: t('configOverview.widgets.configData'),
                value: byKind.ConfigMaps.length + byKind.Secrets.length,
                unit: t('configOverview.widgets.objects'),
                sub: t('configOverview.widgets.configDataSub', { cm: byKind.ConfigMaps.length, sec: byKind.Secrets.length }),
                onClick: () => onOpenResourceKind('ConfigMaps')
              },
              {
                key: 'certs',
                label: t('configOverview.widgets.tlsCerts'),
                value: tlsCerts.length,
                unit: t('configOverview.widgets.certificates'),
                warn: certs.attention.length > 0,
                segments: [
                  { key: 'ok', tone: 'running', count: okCerts, label: t('configOverview.widgets.valid') },
                  { key: 'expiring', tone: 'warning', count: certs.expiring.length, label: t('configOverview.widgets.expiring') },
                  { key: 'expired', tone: 'failed', count: certs.expired.length, label: t('configOverview.widgets.expired') }
                ],
                onClick: openCerts
              },
              {
                key: 'hpa',
                label: t('configOverview.widgets.autoscalers'),
                value: hpas.length,
                unit: t('configOverview.hpas'),
                segments: [
                  { key: 'stable', tone: 'running', count: hpas.length - scalingHpas, label: t('configOverview.widgets.stable') },
                  { key: 'scaling', tone: 'pending', count: scalingHpas, label: t('configOverview.widgets.scaling') }
                ],
                onClick: () => onOpenResourceKind('HorizontalPodAutoscalers')
              },
              {
                key: 'pdb',
                label: t('configOverview.widgets.budgets'),
                value: pdbs.length,
                unit: t('configOverview.pdbs'),
                warn: blockingPdbs > 0,
                segments: [
                  { key: 'allow', tone: 'running', count: pdbs.length - blockingPdbs, label: t('configOverview.widgets.allowEvictions') },
                  { key: 'block', tone: 'warning', count: blockingPdbs, label: t('configOverview.widgets.blockDrains') }
                ],
                onClick: () => onOpenResourceKind('PodDisruptionBudgets')
              },
              {
                key: 'webhooks',
                label: t('configOverview.webhooks'),
                value: byKind.MutatingWebhookConfigurations.length + byKind.ValidatingWebhookConfigurations.length,
                unit: t('configOverview.widgets.configs'),
                sub: t('configOverview.widgets.webhooksSub', {
                  m: byKind.MutatingWebhookConfigurations.length,
                  v: byKind.ValidatingWebhookConfigurations.length
                }),
                onClick: () => onOpenResourceKind('ValidatingWebhookConfigurations')
              }
            ]}
          />
        )
      }
      case 'kinds':
        return (
          <CountTilesWidget
            shell={shell}
            hint={t('configOverview.widgets.kindsHint')}
            tiles={CONFIG_KINDS.map((kind) => {
              const bad =
                kind === 'PodDisruptionBudgets'
                  ? blockingPdbs
                  : kind === 'Secrets'
                    ? 0
                    : kind === 'HorizontalPodAutoscalers'
                      ? scalingHpas
                      : 0
              return {
                key: kind,
                label: t(`configOverview.kinds.${kind}`),
                count: byKind[kind].length,
                bad,
                meta:
                  kind === 'PodDisruptionBudgets' && bad
                    ? t('configOverview.widgets.pdbsBlocking', { count: bad })
                    : kind === 'HorizontalPodAutoscalers' && bad
                      ? t('configOverview.widgets.hpasScaling', { count: bad })
                      : kind === 'Secrets'
                        ? t('configOverview.widgets.tlsSecrets', {
                            count: byKind.Secrets.filter((s) => /tls/i.test(s.columns.type ?? '')).length
                          })
                        : byKind[kind].length
                          ? t('configOverview.widgets.inUse')
                          : t('configOverview.widgets.none'),
                onClick: () => onOpenResourceKind(kind)
              }
            })}
          />
        )
      case 'certs':
        return (
          <ResourceListWidget
            shell={shell}
            chip={certs.expired.length ? 'bad' : 'warn'}
            empty={t('certs.noneExpiring', { days: TLS_CERT_WARN_DAYS })}
            rows={certs.attention.map((cert) => ({
              key: `${cert.namespace}/${cert.name}`,
              namespace: cert.namespace,
              name: cert.name,
              meta: cert.ingressHosts[0] || cert.hosts[0] || undefined,
              badge:
                cert.status === 'expired'
                  ? { label: t('configOverview.widgets.expiredBadge'), variant: 'failed' }
                  : { label: t('certs.daysLeft', { count: cert.daysRemaining ?? 0 }), variant: 'warning' },
              onClick: () => onNavigateToResource({ kind: 'Secrets', namespace: cert.namespace, name: cert.name })
            }))}
          />
        )
      case 'hpas':
        return (
          <ResourceListWidget
            shell={shell}
            hint={t('configOverview.widgets.hpasHint')}
            chip="neutral"
            empty={t('configOverview.noHpas')}
            rows={hpas.map((item) => ({
              key: item.id,
              namespace: item.namespace,
              name: item.columns.target && item.columns.target !== '-' ? item.columns.target : item.name,
              meta: t('configOverview.widgets.hpaMeta', { replicas: item.columns.replicas, range: item.columns.minMax }),
              badge: {
                label: item.statusText === 'Stable' ? t('configOverview.widgets.stableBadge') : t('configOverview.widgets.scalingBadge'),
                variant: item.statusText === 'Stable' ? 'running' : 'pending'
              },
              onClick: navigate('HorizontalPodAutoscalers', item)
            }))}
          />
        )
      case 'pdbs':
        return (
          <ResourceListWidget
            shell={shell}
            hint={t('configOverview.widgets.pdbsHint')}
            chip={blockingPdbs ? 'warn' : 'neutral'}
            empty={t('configOverview.widgets.noPdbs')}
            rows={pdbs.map((item) => ({
              key: item.id,
              namespace: item.namespace,
              name: item.name,
              meta: t('configOverview.widgets.pdbMeta', {
                current: item.columns.currentHealthy,
                desired: item.columns.desiredHealthy
              }),
              badge: blocksDrains(item)
                ? { label: t('configOverview.widgets.blocksBadge'), variant: 'warning' }
                : {
                    label: t('configOverview.widgets.allowsBadge', { count: Number(item.columns.allowedDisruptions ?? 0) }),
                    variant: 'running'
                  },
              onClick: navigate('PodDisruptionBudgets', item)
            }))}
          />
        )
      case 'secretTypes':
        return (
          <BarsWidget
            shell={shell}
            hint={t('configOverview.widgets.secretTypesHint')}
            empty={t('configOverview.widgets.noSecrets')}
            rows={countBy(byKind.Secrets, (s) => s.columns.type ?? 'Opaque').map((r) => ({
              key: r.label,
              label: r.label,
              value: r.count
            }))}
          />
        )
      case 'quotas':
        return (
          <ResourceListWidget
            shell={shell}
            chip="neutral"
            empty={t('configOverview.noQuotas')}
            rows={byKind.ResourceQuotas.map((item) => ({
              key: item.id,
              namespace: item.namespace,
              name: item.name,
              meta: Number.isFinite(Number(item.columns.hard))
                ? t('configOverview.widgets.quotaMeta', { count: Number(item.columns.hard) })
                : undefined,
              onClick: navigate('ResourceQuotas', item)
            }))}
          />
        )
    }
  }

  return (
    <OverviewPage>
      <OverviewDashboard
        pageId="configOverview"
        widgets={WIDGETS}
        version={LAYOUT_VERSION}
        titleOf={(id) => t(`configOverview.widgetTitles.${id}`)}
        render={renderWidget}
      />
    </OverviewPage>
  )
}
