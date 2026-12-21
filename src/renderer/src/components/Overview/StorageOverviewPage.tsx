import { useMemo } from 'react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import type { ResourceKind } from '@shared/resourceKinds'
import type { ResourceFocus } from '@shared/types/navigation'
import type { ResourceListItem } from '@shared/types/resource'
import { parseQuantity } from '@shared/quantity'
import { useResourceList } from '../../queries/useResourceList'
import { pvcMetricsKey, usePvcTableMetrics } from '../../queries/usePvcTableMetrics'
import { formatBytes } from '../../format'
import { LoadingState } from '../ResourceTable/EmptyErrorStates'
import { OverviewPage } from './OverviewPage'
import { OverviewDashboard } from '../Dashboard/OverviewDashboard'
import type { DashboardWidgetDef } from '../Dashboard/dashboardLayout'
import { Widget, WidgetEmpty, type WidgetShell } from '../Dashboard/Widget'
import {
  BarsWidget,
  CountTilesWidget,
  KpiStripWidget,
  ResourceListWidget,
  type StatusTone
} from '../Dashboard/commonWidgets'

interface StorageOverviewPageProps {
  clusterId: string
  isActive: boolean
  onOpenResourceKind: (kind: ResourceKind) => void
  onNavigateToResource: (focus: ResourceFocus, item?: ResourceListItem) => void
}

const STORAGE_KINDS = ['PersistentVolumeClaims', 'PersistentVolumes', 'StorageClasses'] as const satisfies readonly ResourceKind[]

type StorageKind = (typeof STORAGE_KINDS)[number]

type StorageWidgetId = 'health' | 'fullest' | 'unbound' | 'kinds' | 'classes' | 'capacityByNs' | 'available'

const LAYOUT_VERSION = 1

const WIDGETS: readonly DashboardWidgetDef<StorageWidgetId>[] = [
  { id: 'health', span: 12, min: 6, max: 12 },
  { id: 'fullest', span: 8, min: 4, max: 12 },
  { id: 'unbound', span: 4, min: 3, max: 12 },
  { id: 'kinds', span: 6, min: 4, max: 12 },
  { id: 'classes', span: 6, min: 4, max: 12 },
  { id: 'capacityByNs', span: 6, min: 3, max: 12 },
  { id: 'available', span: 6, min: 4, max: 12 }
]

/** A claim this full is called out; the danger line is where writes start failing soon. */
const WARN_PERCENT = 80
const DANGER_PERCENT = 90

function itemsOf(data: { items: ResourceListItem[] } | { error: string } | undefined): ResourceListItem[] {
  return data && !('error' in data) ? data.items : []
}

function fillTone(percent: number): string {
  if (percent >= DANGER_PERCENT) return 'var(--ml-status-danger-solid)'
  if (percent >= WARN_PERCENT) return 'var(--ml-status-warning-solid)'
  return 'var(--ml-accent-indicator)'
}

export function StorageOverviewPage({
  clusterId,
  isActive,
  onOpenResourceKind,
  onNavigateToResource
}: StorageOverviewPageProps): React.JSX.Element {
  const { t } = useTranslation()

  const pvc = useResourceList(clusterId, 'ALL', 'PersistentVolumeClaims', isActive)
  const pv = useResourceList(clusterId, 'ALL', 'PersistentVolumes', isActive)
  const sc = useResourceList(clusterId, 'ALL', 'StorageClasses', isActive)
  const pvcUsage = usePvcTableMetrics(clusterId, 'ALL', isActive)

  const byKind = useMemo(
    (): Record<StorageKind, ResourceListItem[]> => ({
      PersistentVolumeClaims: itemsOf(pvc.data),
      PersistentVolumes: itemsOf(pv.data),
      StorageClasses: itemsOf(sc.data)
    }),
    [pvc.data, pv.data, sc.data]
  )

  const loading = pvc.isLoading || pv.isLoading || sc.isLoading

  const claims = byKind.PersistentVolumeClaims
  const volumes = byKind.PersistentVolumes
  const unbound = useMemo(() => claims.filter((c) => c.statusText !== 'Bound'), [claims])
  const available = useMemo(() => volumes.filter((v) => v.statusText === 'Available'), [volumes])
  const released = useMemo(() => volumes.filter((v) => v.statusText === 'Released' || v.statusText === 'Failed'), [volumes])

  const fullest = useMemo(
    () =>
      claims
        .map((item) => ({ item, usage: pvcUsage.get(pvcMetricsKey(item.namespace, item.name)) }))
        .filter((row) => row.usage?.percent !== undefined)
        .sort((a, b) => (b.usage?.percent ?? 0) - (a.usage?.percent ?? 0)),
    [claims, pvcUsage]
  )
  const nearlyFull = fullest.filter((r) => (r.usage?.percent ?? 0) >= WARN_PERCENT)
  const critical = fullest.filter((r) => (r.usage?.percent ?? 0) >= DANGER_PERCENT)

  const requested = useMemo(() => claims.reduce((sum, c) => sum + parseQuantity(c.columns.capacity), 0), [claims])
  const capacityByNs = useMemo(() => {
    const map = new Map<string, number>()
    for (const c of claims) map.set(c.namespace, (map.get(c.namespace) ?? 0) + parseQuantity(c.columns.capacity))
    return [...map.entries()]
      .filter(([, bytes]) => bytes > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
  }, [claims])

  if (loading && STORAGE_KINDS.every((k) => byKind[k].length === 0)) return <LoadingState />

  const navigate = (kind: ResourceKind, item: ResourceListItem) => (): void =>
    onNavigateToResource({ kind, namespace: item.namespace, name: item.name }, item)

  function renderWidget(id: StorageWidgetId, shell: WidgetShell): React.ReactNode {
    switch (id) {
      case 'health': {
        const tone: StatusTone = critical.length ? 'danger' : unbound.length || nearlyFull.length ? 'warning' : 'success'
        const reasons = [
          critical.length ? t('storageOverview.widgets.criticalCount', { count: critical.length }) : '',
          nearlyFull.length > critical.length
            ? t('storageOverview.widgets.nearlyFullCount', { count: nearlyFull.length - critical.length })
            : '',
          unbound.length ? t('storageOverview.widgets.unboundCount', { count: unbound.length }) : ''
        ].filter(Boolean)
        const top = fullest[0]
        return (
          <KpiStripWidget
            shell={shell}
            status={{
              label: t('workloadsOverview.widgets.status'),
              tone,
              headline: tone === 'success' ? t('storageOverview.widgets.allGood') : t('workloadsOverview.widgets.needsAttention'),
              sub: reasons.length ? reasons.join(' · ') : t('storageOverview.widgets.nothingPending')
            }}
            tiles={[
              {
                key: 'claims',
                label: t('storageOverview.kinds.PersistentVolumeClaims'),
                value: claims.length,
                warn: unbound.length > 0,
                segments: [
                  { key: 'bound', tone: 'running', count: claims.length - unbound.length, label: t('storageOverview.widgets.bound') },
                  { key: 'unbound', tone: 'pending', count: unbound.length, label: t('storageOverview.widgets.unbound') }
                ],
                onClick: () => onOpenResourceKind('PersistentVolumeClaims')
              },
              {
                key: 'volumes',
                label: t('storageOverview.kinds.PersistentVolumes'),
                value: volumes.length,
                segments: [
                  {
                    key: 'bound',
                    tone: 'running',
                    count: volumes.length - available.length - released.length,
                    label: t('storageOverview.widgets.bound')
                  },
                  { key: 'available', tone: 'succeeded', count: available.length, label: t('storageOverview.widgets.available') },
                  { key: 'released', tone: 'other', count: released.length, label: t('storageOverview.widgets.released') }
                ],
                onClick: () => onOpenResourceKind('PersistentVolumes')
              },
              {
                key: 'requested',
                label: t('storageOverview.widgets.requested'),
                value: requested > 0 ? formatBytes(requested) : '—',
                sub: t('storageOverview.widgets.requestedSub', { count: claims.length }),
                onClick: () => onOpenResourceKind('PersistentVolumeClaims')
              },
              {
                key: 'fullest',
                label: t('storageOverview.widgets.fullestClaim'),
                value: top ? `${Math.round(top.usage?.percent ?? 0)}%` : '—',
                warn: nearlyFull.length > 0,
                mono: Boolean(top),
                sub: top ? top.item.name : t('storageOverview.widgets.noMetrics'),
                onClick: top ? navigate('PersistentVolumeClaims', top.item) : undefined
              }
            ]}
          />
        )
      }
      case 'fullest':
        return (
          <Widget {...shell} hint={t('storageOverview.widgets.fullestHint', { warn: WARN_PERCENT, danger: DANGER_PERCENT })}>
            {fullest.length === 0 ? (
              <WidgetEmpty>{t('storageOverview.noUsage')}</WidgetEmpty>
            ) : (
              <ol className="ml-top-list">
                {fullest.slice(0, 8).map(({ item, usage }, i) => {
                  const pct = usage?.percent ?? 0
                  return (
                    <li key={item.id} style={{ '--bar': fillTone(pct) } as CSSProperties}>
                      <button type="button" onClick={navigate('PersistentVolumeClaims', item)} title={`${item.namespace}/${item.name}`}>
                        <span className="ml-top-list__rank">{i + 1}</span>
                        <span className="ml-top-list__name">{item.name}</span>
                        <span className="ml-top-list__value">
                          {usage?.usedBytes !== undefined && usage.capacityBytes !== undefined
                            ? t('storageOverview.usageMeta', {
                                percent: Math.round(pct),
                                used: formatBytes(usage.usedBytes),
                                capacity: formatBytes(usage.capacityBytes)
                              })
                            : `${Math.round(pct)}%`}
                        </span>
                        <span className="ml-top-list__bar" aria-hidden>
                          <span style={{ width: `max(${Math.min(100, pct)}%, 3px)` }} />
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            )}
          </Widget>
        )
      case 'unbound':
        return (
          <ResourceListWidget
            shell={shell}
            chip="warn"
            empty={t('storageOverview.noUnboundClaims')}
            rows={unbound.map((item) => ({
              key: item.id,
              namespace: item.namespace,
              name: item.name,
              meta: item.columns.capacity !== '-' ? item.columns.capacity : undefined,
              badge: { label: item.statusText, variant: item.statusText === 'Lost' ? 'failed' : 'pending' },
              onClick: navigate('PersistentVolumeClaims', item)
            }))}
          />
        )
      case 'kinds':
        return (
          <CountTilesWidget
            shell={shell}
            tiles={STORAGE_KINDS.map((kind) => {
              const bad = kind === 'PersistentVolumeClaims' ? unbound.length : 0
              return {
                key: kind,
                label: t(`storageOverview.kinds.${kind}`),
                count: byKind[kind].length,
                bad,
                meta:
                  kind === 'PersistentVolumeClaims'
                    ? bad
                      ? t('storageOverview.widgets.unboundCount', { count: bad })
                      : t('storageOverview.noUnboundClaims')
                    : kind === 'PersistentVolumes'
                      ? t('storageOverview.widgets.availableCount', { count: available.length })
                      : byKind[kind].length
                        ? t('configOverview.widgets.inUse')
                        : t('configOverview.widgets.none'),
                onClick: () => onOpenResourceKind(kind)
              }
            })}
          />
        )
      case 'classes':
        return (
          <ResourceListWidget
            shell={shell}
            chip="neutral"
            empty={t('storageOverview.widgets.noClasses')}
            rows={byKind.StorageClasses.map((item) => ({
              key: item.id,
              tag: item.columns.reclaimPolicy !== '-' ? item.columns.reclaimPolicy : undefined,
              name: item.name,
              meta: item.columns.provisioner,
              onClick: navigate('StorageClasses', item)
            }))}
          />
        )
      case 'capacityByNs':
        return (
          <BarsWidget
            shell={shell}
            hint={t('storageOverview.widgets.capacityHint')}
            empty={t('storageOverview.widgets.noClaims')}
            rows={capacityByNs.map(([ns, bytes]) => ({ key: ns, label: ns, value: bytes, display: formatBytes(bytes) }))}
          />
        )
      case 'available':
        return (
          <ResourceListWidget
            shell={shell}
            hint={t('storageOverview.widgets.availableHint')}
            chip="neutral"
            empty={t('storageOverview.noAvailableVolumes')}
            rows={[...available, ...released].map((item) => ({
              key: item.id,
              name: item.name,
              meta: item.columns.capacity !== '-' ? item.columns.capacity : undefined,
              badge: {
                label: item.statusText,
                variant: item.statusText === 'Available' ? 'pending' : item.statusText === 'Failed' ? 'failed' : 'unknown'
              },
              onClick: () => onNavigateToResource({ kind: 'PersistentVolumes', namespace: '', name: item.name }, item)
            }))}
          />
        )
    }
  }

  return (
    <OverviewPage>
      <OverviewDashboard
        pageId="storageOverview"
        widgets={WIDGETS}
        version={LAYOUT_VERSION}
        titleOf={(id) => t(`storageOverview.widgetTitles.${id}`)}
        render={renderWidget}
      />
    </OverviewPage>
  )
}
