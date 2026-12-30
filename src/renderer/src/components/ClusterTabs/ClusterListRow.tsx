import { useState } from 'react'
import { Button, Dropdown, Modal, Tooltip } from 'antd'
import type { MenuProps } from 'antd'
import { ArrowUpRight, MoreHorizontal, Pencil, PlugZap, RefreshCw, Star, Trash2, Unplug } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ConnectionStatus } from '@shared/types/cluster'
import { Icon } from '../ui/Icon'
import { StatusBadge, type StatusBadgeVariant } from '../ui/StatusBadge'
import type { ClusterEntry } from '../../stores/clusterStore'
import { useClusterStore } from '../../stores/clusterStore'
import { useResourceList } from '../../queries/useResourceList'
import { connectCluster, disconnectCluster } from '../../clusterConnect'
import { ClusterAvatar } from './ClusterAvatar'
import { HighlightText } from './ClusterSearchInput'

export type ClusterView = 'list' | 'cards' | 'compact'

interface ClusterItemProps {
  cluster: ClusterEntry
  searchQuery: string
  onEdit: (cluster: ClusterEntry) => void
}

const STATUS_VARIANT: Record<ConnectionStatus, StatusBadgeVariant> = {
  connected: 'running',
  connecting: 'pending',
  error: 'failed',
  idle: 'default',
  disconnected: 'default'
}

const STATUS_KEY: Record<ConnectionStatus, string> = {
  connected: 'common.connected',
  connecting: 'common.connecting',
  error: 'common.connectionError',
  idle: 'common.idle',
  disconnected: 'common.disconnected'
}

function endpointHost(endpoint: string | undefined): string | null {
  if (!endpoint) return null
  try {
    return new URL(endpoint).host
  } catch {
    return endpoint
  }
}

/** "3 min ago" in the UI language; falls back to the date for anything older than a week. */
export function useRelativeTime(): (iso: string | undefined) => string | null {
  const { i18n } = useTranslation()
  return (iso) => {
    const ms = iso ? Date.parse(iso) : NaN
    if (!Number.isFinite(ms)) return null
    const diff = (ms - Date.now()) / 1000
    const rtf = new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto' })
    const abs = Math.abs(diff)
    if (abs < 60) return rtf.format(Math.round(diff), 'second')
    if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute')
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour')
    if (abs < 7 * 86400) return rtf.format(Math.round(diff / 86400), 'day')
    return new Date(ms).toLocaleDateString(i18n.language)
  }
}

/**
 * Node count of a connected cluster, kept current while the row is on screen (shares the watch and
 * the cache with the Nodes page). Read once, it showed the count from when the page was opened.
 */
function useNodeCount(cluster: ClusterEntry): number | undefined {
  const { data } = useResourceList(cluster.status === 'connected' ? cluster.id : null, 'ALL', 'Nodes', true)
  return data && 'items' in data ? data.items.length : undefined
}

export function ClusterStatus({ cluster }: { cluster: ClusterEntry }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <StatusBadge
      label={t(STATUS_KEY[cluster.status])}
      variant={STATUS_VARIANT[cluster.status]}
      detail={cluster.status === 'error' ? cluster.errorMessage : undefined}
    />
  )
}

function ClusterFacts({ cluster, nodeCount }: { cluster: ClusterEntry; nodeCount: number | undefined }): React.JSX.Element | null {
  const { t } = useTranslation()
  const parts = [
    cluster.serverVersion,
    cluster.namespaces ? t('clustersHub.namespaces', { count: cluster.namespaces.length }) : null,
    nodeCount !== undefined ? t('clustersHub.nodes', { count: nodeCount }) : null
  ].filter(Boolean)
  if (parts.length === 0) return null
  return (
    <span className="ml-clusters__facts">
      {parts.map((p) => (
        <span key={p}>{p}</span>
      ))}
    </span>
  )
}

/** Favorite + Open/Connect + overflow menu (edit, test, disconnect, remove). Same in every view. */
export function ClusterActions({
  cluster,
  onEdit,
  compact
}: {
  cluster: ClusterEntry
  onEdit: (cluster: ClusterEntry) => void
  compact?: boolean
}): React.JSX.Element {
  const { t } = useTranslation()
  const openClusterTab = useClusterStore((s) => s.openClusterTab)
  const toggleFavorite = useClusterStore((s) => s.toggleFavorite)
  const removeCluster = useClusterStore((s) => s.removeCluster)
  const [testing, setTesting] = useState(false)
  const connected = cluster.status === 'connected'

  async function test(): Promise<void> {
    setTesting(true)
    try {
      await connectCluster(cluster.id, cluster.source, cluster.contextName)
    } finally {
      setTesting(false)
    }
  }

  function confirmRemove(): void {
    Modal.confirm({
      title: t('clustersHub.removeTitle', { name: cluster.customName }),
      content: t('clustersHub.removeBody'),
      okText: t('clustersHub.remove'),
      okButtonProps: { danger: true },
      cancelText: t('common.cancel'),
      onOk: async () => {
        await disconnectCluster(cluster.id)
        await window.api.clusterStore.remove(cluster.id)
        removeCluster(cluster.id)
      }
    })
  }

  const menu: MenuProps = {
    items: [
      { key: 'edit', icon: <Icon icon={Pencil} variant="detail" />, label: t('clustersHub.edit') },
      {
        key: 'test',
        icon: <Icon icon={RefreshCw} variant="detail" />,
        label: connected ? t('clustersHub.reconnect') : t('clustersHub.testConnection')
      },
      ...(connected
        ? [{ key: 'disconnect', icon: <Icon icon={Unplug} variant="detail" />, label: t('clustersHub.disconnect') }]
        : []),
      { type: 'divider' as const },
      { key: 'remove', icon: <Icon icon={Trash2} variant="detail" />, label: t('clustersHub.remove'), danger: true }
    ],
    onClick: ({ key, domEvent }) => {
      domEvent.stopPropagation()
      if (key === 'edit') onEdit(cluster)
      if (key === 'test') void test()
      if (key === 'disconnect') void disconnectCluster(cluster.id)
      if (key === 'remove') confirmRemove()
    }
  }

  return (
    <div className="ml-clusters__actions" onClick={(e) => e.stopPropagation()}>
      <Tooltip title={cluster.isFavorite ? t('clustersHub.unfavorite') : t('clustersHub.favorite')}>
        <Button
          type="text"
          size={compact ? 'small' : 'middle'}
          aria-pressed={cluster.isFavorite}
          aria-label={cluster.isFavorite ? t('clustersHub.unfavorite') : t('clustersHub.favorite')}
          className={`ml-clusters__fav${cluster.isFavorite ? ' is-on' : ''}`}
          icon={<Icon icon={Star} variant="action" fill={cluster.isFavorite ? 'currentColor' : 'none'} />}
          onClick={() => toggleFavorite(cluster.id)}
        />
      </Tooltip>
      <Button
        size={compact ? 'small' : 'middle'}
        loading={testing}
        icon={<Icon icon={connected ? ArrowUpRight : PlugZap} variant="action" />}
        onClick={() => openClusterTab(cluster.id)}
      >
        {connected ? t('clustersHub.open') : t('clustersHub.connect')}
      </Button>
      <Dropdown trigger={['click']} menu={menu} placement="bottomRight">
        <Button
          type="text"
          size={compact ? 'small' : 'middle'}
          aria-label={t('clustersHub.more')}
          icon={<Icon icon={MoreHorizontal} variant="action" />}
        />
      </Dropdown>
    </div>
  )
}

function Identity({ cluster, searchQuery, avatarSize }: { cluster: ClusterEntry; searchQuery: string; avatarSize: number }): React.JSX.Element {
  const { t } = useTranslation()
  const showContext = cluster.contextName !== cluster.customName
  return (
    <div className="ml-clusters__identity">
      <ClusterAvatar
        logoUrl={cluster.logoUrl}
        name={cluster.customName}
        contextName={cluster.contextName}
        endpoint={cluster.endpoint}
        size={avatarSize}
      />
      <div className="ml-clusters__names">
        <span className="ml-clusters__name" title={cluster.customName}>
          <HighlightText text={cluster.customName} query={searchQuery} />
          {cluster.origin === 'org' ? <span className="ml-clusters__tag">{t('clustersHub.org')}</span> : null}
        </span>
        {showContext ? (
          <span className="ml-clusters__context" title={cluster.contextName}>
            <HighlightText text={cluster.contextName} query={searchQuery} />
          </span>
        ) : null}
      </div>
    </div>
  )
}

/** List and compact views share one grid; compact drops the avatar size and the second line. */
export function ClusterRow({ cluster, searchQuery, onEdit, compact }: ClusterItemProps & { compact?: boolean }): React.JSX.Element {
  const openClusterTab = useClusterStore((s) => s.openClusterTab)
  const nodeCount = useNodeCount(cluster)
  const relative = useRelativeTime()
  const host = endpointHost(cluster.endpoint)
  return (
    <div
      role="row"
      className={`ml-clusters__row${compact ? ' is-compact' : ''}`}
      onDoubleClick={() => openClusterTab(cluster.id)}
    >
      <div role="cell">
        <Identity cluster={cluster} searchQuery={searchQuery} avatarSize={compact ? 22 : 32} />
      </div>
      <div role="cell" className="ml-clusters__endpoint" title={cluster.endpoint}>
        {host ? <HighlightText text={host} query={searchQuery} /> : '—'}
      </div>
      <div role="cell">
        <ClusterStatus cluster={cluster} />
      </div>
      <div role="cell">
        <ClusterFacts cluster={cluster} nodeCount={nodeCount} />
      </div>
      <div role="cell" className="ml-clusters__time">
        {relative(cluster.lastOpenedAt) ?? '—'}
      </div>
      <div role="cell">
        <ClusterActions cluster={cluster} onEdit={onEdit} compact={compact} />
      </div>
    </div>
  )
}

export function ClusterCard({ cluster, searchQuery, onEdit }: ClusterItemProps): React.JSX.Element {
  const { t } = useTranslation()
  const nodeCount = useNodeCount(cluster)
  const relative = useRelativeTime()
  const host = endpointHost(cluster.endpoint)
  const opened = relative(cluster.lastOpenedAt)
  return (
    <article className={`ml-clusters__card is-${cluster.status}`}>
      <header className="ml-clusters__card-head">
        <Identity cluster={cluster} searchQuery={searchQuery} avatarSize={36} />
        <ClusterStatus cluster={cluster} />
      </header>
      <dl className="ml-clusters__card-facts">
        <div>
          <dt>{t('clustersHub.endpoint')}</dt>
          <dd title={cluster.endpoint}>{host ? <HighlightText text={host} query={searchQuery} /> : '—'}</dd>
        </div>
        <div>
          <dt>{t('clustersHub.version')}</dt>
          <dd>{cluster.serverVersion ?? '—'}</dd>
        </div>
        <div>
          <dt>{t('clustersHub.namespacesLabel')}</dt>
          <dd>{cluster.namespaces ? cluster.namespaces.length : '—'}</dd>
        </div>
        <div>
          <dt>{t('clustersHub.nodesLabel')}</dt>
          <dd>{nodeCount ?? '—'}</dd>
        </div>
      </dl>
      <footer className="ml-clusters__card-foot">
        <span className="ml-clusters__time">{opened ? t('clustersHub.openedAgo', { time: opened }) : t('clustersHub.neverOpened')}</span>
        <ClusterActions cluster={cluster} onEdit={onEdit} />
      </footer>
    </article>
  )
}
