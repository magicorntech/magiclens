import type { TFunction } from 'i18next'
import {
  Activity,
  Boxes,
  Bug,
  Gauge,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LineChart,
  Network,
  Palette,
  Plug,
  Server,
  Settings2,
  Shield,
  Terminal,
  Workflow,
  type LucideIcon
} from 'lucide-react'
import type { ClusterSettingsSectionId } from '@shared/types/clusterSettings'

export type ClusterSettingsNavId = 'appearance' | 'kubeconfig' | ClusterSettingsSectionId

export type ClusterSettingsNavGroupId = 'cluster' | 'tools' | 'observability' | 'advanced'

/** The pages of the drawer under the headings its list shows, in reading order. */
export const CLUSTER_SETTINGS_NAV_GROUPS: { id: ClusterSettingsNavGroupId; items: ClusterSettingsNavId[] }[] = [
  { id: 'cluster', items: ['appearance', 'general', 'namespaces', 'kubeconfig'] },
  { id: 'tools', items: ['terminal', 'nodeShell', 'proxy'] },
  { id: 'observability', items: ['metrics', 'lensMetrics', 'integrations'] },
  { id: 'advanced', items: ['security', 'network', 'storage', 'performance', 'ui', 'debug'] }
]

export const CLUSTER_SETTINGS_NAV_ICONS: Record<ClusterSettingsNavId, LucideIcon> = {
  appearance: Palette,
  general: Settings2,
  namespaces: Boxes,
  kubeconfig: KeyRound,
  terminal: Terminal,
  nodeShell: Server,
  proxy: Network,
  metrics: LineChart,
  lensMetrics: Activity,
  integrations: Plug,
  security: Shield,
  network: Workflow,
  storage: HardDrive,
  performance: Gauge,
  ui: LayoutDashboard,
  debug: Bug
}

export function clusterSettingsNavLabel(t: TFunction, id: ClusterSettingsNavId): string {
  return id === 'kubeconfig' ? t('clusterEdit.kubeconfig') : t(`clusterSettings.nav.${id}`)
}

/**
 * The card headings and row labels of each page, for the search box. Rows that only show for some
 * values (a custom directory, the bearer token) are listed too: the page they are on is still the
 * right answer. `EditClusterModal.test.tsx` fails when a page renders a label missing here.
 */
export function clusterSettingsRowLabels(t: TFunction): Record<ClusterSettingsNavId, string[]> {
  const s = (key: string): string => t(`clusterSettings.${key}`)
  return {
    appearance: [
      t('clusterEdit.identityTitle'),
      t('clusterEdit.displayName'),
      t('clusterEdit.logo'),
      t('clusterBg.title'),
      t('clusterBg.image'),
      t('clusterBg.ownImage'),
      t('clusterBg.panelTransparency')
    ],
    general: [
      s('general.infoTitle'),
      s('general.context'),
      s('general.endpoint'),
      s('general.version'),
      s('general.clusterId'),
      s('general.status'),
      s('general.lastOpened'),
      s('general.metaTitle'),
      s('general.environment'),
      s('general.tags'),
      s('general.notes')
    ],
    namespaces: [
      s('namespaces.title'),
      s('namespaces.accessible'),
      s('namespaces.default'),
      s('namespaces.pinned'),
      s('namespaces.rbacFilter'),
      s('namespaces.labelGrouping')
    ],
    kubeconfig: [t('clusterEdit.kubeconfig'), t('clusterEdit.kubeconfigSource'), t('clusterEdit.kubeconfigYaml')],
    terminal: [
      s('terminal.title'),
      s('terminal.shell'),
      s('terminal.cwd'),
      s('terminal.cwdPath'),
      s('terminal.defaultNs'),
      s('terminal.syncContext'),
      s('terminal.history'),
      s('terminal.autoComplete'),
      s('terminal.rbac'),
      s('terminal.multiTab'),
      s('terminal.env')
    ],
    nodeShell: [
      s('nodeShell.title'),
      s('nodeShell.image'),
      s('nodeShell.pullPolicy'),
      s('nodeShell.pullSecret'),
      s('nodeShell.cpuLimit'),
      s('nodeShell.memoryLimit'),
      s('nodeShell.privileged'),
      s('nodeShell.runAsRoot'),
      s('nodeShell.nodeSelector'),
      s('nodeShell.tolerations'),
      s('nodeShell.cleanupTtl')
    ],
    proxy: [
      s('proxy.title'),
      s('proxy.httpProxy'),
      s('proxy.httpsProxy'),
      s('proxy.noProxy'),
      s('proxy.username'),
      s('proxy.password'),
      s('proxy.failover')
    ],
    metrics: [
      s('metrics.title'),
      s('metrics.status'),
      s('metrics.source'),
      s('metrics.endpoint'),
      s('metrics.scrape'),
      s('metrics.timeout'),
      'HTTPS',
      s('metrics.auth'),
      s('proxy.username'),
      s('proxy.password'),
      s('metrics.bearerToken'),
      s('metrics.pathPrefix'),
      s('metrics.hideUnused')
    ],
    lensMetrics: [
      s('lensMetrics.title'),
      s('lensMetrics.enabled'),
      'kube-state-metrics',
      'node-exporter',
      s('lensMetrics.autoInstall'),
      s('lensMetrics.autoUpgrade')
    ],
    integrations: [
      t('clusterApps.kinds.grafana'),
      t('clusterApps.kinds.prometheus'),
      t('clusterApps.kinds.argocd'),
      s('integrations.url'),
      t('clusterApps.user'),
      t('clusterApps.password'),
      s('integrations.otherTitle'),
      'Loki',
      'Jaeger',
      'Alertmanager',
      'Webhook'
    ],
    security: [s('security.title'), s('security.rbacViewer'), s('security.encrypt'), s('security.audit')],
    network: [
      s('network.title'),
      s('network.domain'),
      s('network.serviceCidr'),
      s('network.podCidr'),
      s('network.dnsNotes')
    ],
    storage: [s('storage.title'), s('storage.defaultClass'), s('storage.snapshots'), s('storage.csi')],
    performance: [
      s('performance.title'),
      s('performance.rateLimit'),
      s('performance.cache'),
      s('performance.refresh'),
      s('performance.concurrency')
    ],
    ui: [s('ui.title'), s('ui.density'), s('ui.defaultView'), s('ui.favoritesFirst')],
    debug: [
      s('debug.title'),
      s('debug.kubectlProxy'),
      s('debug.apiInspector'),
      s('debug.clientLogs'),
      s('debug.experimental'),
      s('debug.featureFlags')
    ]
  }
}

export interface ClusterSettingsSearchSection {
  id: ClusterSettingsNavId
  label: string
  rows: string[]
}

export interface ClusterSettingsSearchHit {
  id: ClusterSettingsNavId
  /** Labels on the page that match; empty when only the page's own name does. */
  rows: string[]
}

/** Lower-cased in the language being shown: Turkish folds I and İ differently from English. */
export function foldSearchText(value: string, locale?: string): string {
  return value.trim().toLocaleLowerCase(locale)
}

/** Pages whose name or one of whose labels contains the query, in list order; null for no query. */
export function searchClusterSettings(
  sections: ClusterSettingsSearchSection[],
  query: string,
  locale?: string
): ClusterSettingsSearchHit[] | null {
  const needle = foldSearchText(query, locale)
  if (!needle) return null
  const hits: ClusterSettingsSearchHit[] = []
  for (const section of sections) {
    const rows = [...new Set(section.rows)].filter((row) => foldSearchText(row, locale).includes(needle))
    if (rows.length > 0 || foldSearchText(section.label, locale).includes(needle)) {
      hits.push({ id: section.id, rows })
    }
  }
  return hits
}
