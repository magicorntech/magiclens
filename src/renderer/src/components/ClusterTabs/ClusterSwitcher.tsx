import { useMemo } from 'react'
import { Dropdown, type MenuProps } from 'antd'
import { ChevronDown, LayoutList, Plus, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useClusterStore, type ClusterEntry } from '../../stores/clusterStore'
import { Icon } from '../ui/Icon'
import './browserTabs.css'

/** How many not-yet-open clusters the menu offers before "All clusters" takes over. */
const CLOSED_LIMIT = 8

function StatusDot({ cluster }: { cluster: ClusterEntry }): React.JSX.Element {
  return <span className={`ml-browser-tab__status ml-browser-tab__status--${cluster.status}`} aria-hidden />
}

/**
 * The cluster tabs for a narrow window, where a tab strip does not fit: one button names the
 * active cluster and opens a menu of the open tabs, then clusters to open, reopen, all clusters
 * and add. Same store actions as the tab strip, so both stay in step.
 */
export function ClusterSwitcher(): React.JSX.Element {
  const { t } = useTranslation()
  const clusters = useClusterStore((s) => s.clusters)
  const openedTabs = useClusterStore((s) => s.openedTabs)
  const activeView = useClusterStore((s) => s.activeView)
  const activeClusterId = useClusterStore((s) => s.activeClusterId)
  const recentlyClosedTabs = useClusterStore((s) => s.recentlyClosedTabs)
  const setActiveCluster = useClusterStore((s) => s.setActiveCluster)
  const setActiveView = useClusterStore((s) => s.setActiveView)
  const openClusterTab = useClusterStore((s) => s.openClusterTab)
  const reopenClosedTab = useClusterStore((s) => s.reopenClosedTab)
  const setAddClusterModalOpen = useClusterStore((s) => s.setAddClusterModalOpen)

  const openClusters = useMemo(
    () => openedTabs.map((id) => clusters.find((c) => c.id === id)).filter((c): c is ClusterEntry => !!c),
    [openedTabs, clusters]
  )
  const closedClusters = useMemo(() => {
    const open = new Set(openedTabs)
    const rank = (c: ClusterEntry): number => (c.status === 'connected' ? 0 : c.status === 'connecting' ? 1 : 2)
    return clusters
      .filter((c) => !open.has(c.id))
      .sort((a, b) => rank(a) - rank(b) || (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))
      .slice(0, CLOSED_LIMIT)
  }, [clusters, openedTabs])
  const canReopen = recentlyClosedTabs.some((id) => clusters.some((c) => c.id === id))
  const active = activeView === 'tabs' ? openClusters.find((c) => c.id === activeClusterId) : undefined

  const items: MenuProps['items'] = [
    ...(openClusters.length
      ? [
          {
            key: 'open-tabs',
            type: 'group' as const,
            label: t('clusterTabs.allTabs', { count: openClusters.length }),
            children: openClusters.map((c) => ({ key: `tab:${c.id}`, icon: <StatusDot cluster={c} />, label: c.customName }))
          },
          { type: 'divider' as const }
        ]
      : []),
    ...(closedClusters.length
      ? [
          {
            key: 'closed',
            type: 'group' as const,
            label: t('clusterTabs.openCluster'),
            children: closedClusters.map((c) => ({ key: `open:${c.id}`, icon: <StatusDot cluster={c} />, label: c.customName }))
          },
          { type: 'divider' as const }
        ]
      : []),
    ...(canReopen
      ? [{ key: 'reopen', icon: <Icon icon={RotateCcw} variant="detail" />, label: t('clusterTabs.reopen') }]
      : []),
    { key: 'all', icon: <Icon icon={LayoutList} variant="detail" />, label: t('clusterTabs.allClusters') },
    { key: 'add', icon: <Icon icon={Plus} variant="detail" />, label: t('clusterTabs.addCluster') }
  ]

  const onClick: MenuProps['onClick'] = ({ key }) => {
    if (key.startsWith('tab:')) {
      setActiveView('tabs')
      setActiveCluster(key.slice(4))
    } else if (key.startsWith('open:')) openClusterTab(key.slice(5))
    else if (key === 'reopen') reopenClosedTab()
    else if (key === 'all') setActiveView('clusters')
    else if (key === 'add') setAddClusterModalOpen(true)
  }

  const label = active ? active.customName : t('clusterTabs.newTab')
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomLeft"
      menu={{
        className: 'ml-browser-tabs__menu ml-cluster-switcher__menu',
        items,
        onClick,
        selectable: true,
        selectedKeys: active ? [`tab:${active.id}`] : []
      }}
    >
      <button
        type="button"
        className="ml-cluster-switcher titlebar-no-drag"
        aria-label={`${t('clusterTabs.switcher')}: ${label}`}
        title={label}
      >
        {active ? <StatusDot cluster={active} /> : null}
        <span className="ml-cluster-switcher__name">{label}</span>
        {openClusters.length > 1 ? <span className="ml-cluster-switcher__count">{openClusters.length}</span> : null}
        <Icon icon={ChevronDown} variant="micro" />
      </button>
    </Dropdown>
  )
}
