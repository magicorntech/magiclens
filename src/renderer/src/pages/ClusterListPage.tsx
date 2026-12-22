import { Fragment, useMemo, useState } from 'react'
import { Button, Empty, Segmented, Select, Tooltip } from 'antd'
import {
  AlignJustify,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Cloud,
  HelpCircle,
  History,
  LayoutGrid,
  LayoutList,
  Layers,
  PlugZap,
  Plus,
  Star,
  Unplug,
  type LucideIcon
} from 'lucide-react'
import { CLOUD_PROVIDER_LABELS } from '@shared/cloudProvider'
import { useTranslation } from 'react-i18next'
import { useClusterStore } from '../stores/clusterStore'
import type { ClusterEntry } from '../stores/clusterStore'
import { clusterFilterValues, matchesFilter, matchesSearch, sortClustersByConnection } from '../clusterFilter'
import type { ClusterFilter } from '../clusterFilter'
import { CLUSTER_GROUP_ORDER, groupClustersByProvider, type ClusterGroup, type ClusterGroupId } from '../clusterGroups'
import { CLOUD_PROVIDER_ICONS } from '../icons/cloudProviderIcons'
import { ClusterCard, ClusterRow, type ClusterView } from '../components/ClusterTabs/ClusterListRow'
import { ClusterSearchInput } from '../components/ClusterTabs/ClusterSearchInput'
import { EditClusterModal } from '../components/ClusterTabs/EditClusterModal'
import { HubPageHero } from '../components/Layout/HubPageHero'
import { Icon } from '../components/ui/Icon'
import '../components/ClusterTabs/clusterHub.css'

type ClusterSort = 'status' | 'name' | 'recent'

const VIEW_KEY = 'ml.clusters.view'
const SORT_KEY = 'ml.clusters.sort'
const GROUP_KEY = 'ml.clusters.groupByProvider'

const FILTER_ICONS: Record<ClusterFilter, LucideIcon> = {
  all: Layers,
  favorites: Star,
  connected: PlugZap,
  disconnected: Unplug,
  error: CircleAlert,
  recent: History
}
const COLLAPSED_KEY = 'ml.clusters.collapsedGroups'

function readCollapsed(): Set<ClusterGroupId> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return new Set()
    return new Set(CLUSTER_GROUP_ORDER.filter((id) => parsed.includes(id)))
  } catch {
    return new Set()
  }
}

function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback
  } catch {
    return fallback
  }
}

function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage unavailable: the choice just won't persist */
  }
}

const byName = (a: ClusterEntry, b: ClusterEntry): number =>
  (a.customName || a.contextName).localeCompare(b.customName || b.contextName)

function sortClusters(list: ClusterEntry[], sort: ClusterSort): ClusterEntry[] {
  if (sort === 'name') return [...list].sort(byName)
  if (sort === 'recent') {
    return [...list].sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '') || byName(a, b))
  }
  return sortClustersByConnection(list)
}

function ProviderMark({ id }: { id: ClusterGroupId }): React.JSX.Element {
  if (id === 'other') {
    return (
      <span className="ml-clusters__group-mark ml-clusters__group-mark--other" aria-hidden>
        <Icon icon={HelpCircle} variant="detail" />
      </span>
    )
  }
  return (
    <span
      className={`ml-cluster-avatar ml-cluster-avatar--${id} ml-clusters__group-mark`}
      style={{ '--ml-avatar-size': '20px' } as React.CSSProperties}
      aria-hidden
    >
      <img src={CLOUD_PROVIDER_ICONS[id]} alt="" width={20} height={20} draggable={false} />
    </span>
  )
}

interface GroupToggleProps {
  group: ClusterGroup<ClusterEntry>
  label: string
  expanded: boolean
  onToggle: () => void
}

function GroupToggle({ group, label, expanded, onToggle }: GroupToggleProps): React.JSX.Element {
  return (
    <button
      type="button"
      className="ml-clusters__group-toggle"
      aria-expanded={expanded}
      aria-controls={`ml-cluster-group-${group.id}`}
      onClick={onToggle}
    >
      <Icon icon={expanded ? ChevronDown : ChevronRight} variant="detail" className="ml-clusters__group-chevron" />
      <ProviderMark id={group.id} />
      <span className="ml-clusters__group-label">{label}</span>
      <span className="ml-clusters__count">{group.clusters.length}</span>
    </button>
  )
}

export function ClusterListPage(): React.JSX.Element {
  const { t } = useTranslation()
  const clusters = useClusterStore((s) => s.clusters)
  const setAddClusterModalOpen = useClusterStore((s) => s.setAddClusterModalOpen)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<ClusterFilter>('all')
  const [view, setViewState] = useState<ClusterView>(() => readPref(VIEW_KEY, ['list', 'cards', 'compact'], 'list'))
  const [sort, setSortState] = useState<ClusterSort>(() => readPref(SORT_KEY, ['status', 'name', 'recent'], 'status'))
  const [editingCluster, setEditingCluster] = useState<ClusterEntry | null>(null)
  const [grouped, setGroupedState] = useState<boolean>(() => readPref(GROUP_KEY, ['on', 'off'], 'off') === 'on')
  const [collapsed, setCollapsedState] = useState<Set<ClusterGroupId>>(readCollapsed)

  const setView = (v: ClusterView): void => {
    setViewState(v)
    writePref(VIEW_KEY, v)
  }
  const setSort = (v: ClusterSort): void => {
    setSortState(v)
    writePref(SORT_KEY, v)
  }
  const toggleGrouped = (): void => {
    setGroupedState((on) => {
      writePref(GROUP_KEY, on ? 'off' : 'on')
      return !on
    })
  }
  const toggleGroup = (id: ClusterGroupId): void => {
    setCollapsedState((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      writePref(COLLAPSED_KEY, JSON.stringify([...next]))
      return next
    })
  }
  const groupLabel = (id: ClusterGroupId): string =>
    id === 'other' ? t('clustersHub.groupOther') : CLOUD_PROVIDER_LABELS[id]

  // Counts per filter follow the search, so each tab says how many it would show.
  const searched = useMemo(() => clusters.filter((c) => matchesSearch(c, search)), [clusters, search])
  const counts = useMemo(
    () => Object.fromEntries(clusterFilterValues.map((f) => [f, searched.filter((c) => matchesFilter(c, f)).length])),
    [searched]
  ) as Record<ClusterFilter, number>
  const visible = useMemo(
    () => sortClusters(searched.filter((c) => matchesFilter(c, filter)), filter === 'recent' ? 'recent' : sort),
    [searched, filter, sort]
  )
  const groups = useMemo(() => (grouped ? groupClustersByProvider(visible) : null), [grouped, visible])

  const addButton = (
    <Button type="primary" icon={<Icon icon={Plus} variant="action" />} onClick={() => setAddClusterModalOpen(true)}>
      {t('clustersHub.add')}
    </Button>
  )

  return (
    <div className="ml-cluster-hub ml-clusters">
      <div className="ml-clusters__header">
        <HubPageHero
          icon={Layers}
          eyebrow={t('clustersHub.brandEyebrow')}
          title={t('clustersHub.title')}
          subtitle={t('clustersHub.subtitle')}
          actions={addButton}
        />

        <div className="ml-clusters__toolbar">
          <div className="ml-clusters__search">
            <ClusterSearchInput value={search} onChange={setSearch} placeholder={t('clustersHub.searchPlaceholder')} />
          </div>
          <div className="ml-clusters__filters" role="tablist" aria-label={t('clustersHub.filterLabel')}>
            {clusterFilterValues.map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                className={`ml-clusters__filter${filter === f ? ' is-active' : ''}${f === 'error' && counts.error > 0 ? ' is-alert' : ''}`}
                onClick={() => setFilter(f)}
              >
                <Icon icon={FILTER_ICONS[f]} variant="detail" className={`ml-clusters__filter-icon ml-clusters__filter-icon--${f}`} />
                {t(`clustersHub.filters.${f}`)}
                <span className="ml-clusters__count">{counts[f]}</span>
              </button>
            ))}
          </div>
          <div className="ml-clusters__view-controls">
            <Tooltip title={t('clustersHub.groupByProviderHint')}>
              <Button
                color={grouped ? 'primary' : 'default'}
                variant={grouped ? 'filled' : 'outlined'}
                icon={<Icon icon={Cloud} variant="action" />}
                aria-pressed={grouped}
                onClick={toggleGrouped}
              >
                {t('clustersHub.groupByProvider')}
              </Button>
            </Tooltip>
            <Select
              size="middle"
              value={sort}
              onChange={setSort}
              disabled={filter === 'recent'}
              className="ml-clusters__sort"
              aria-label={t('clustersHub.sortLabel')}
              popupMatchSelectWidth={false}
              options={[
                { value: 'status', label: t('clustersHub.sortStatus') },
                { value: 'name', label: t('clustersHub.sortName') },
                { value: 'recent', label: t('clustersHub.sortRecent') }
              ]}
            />
            <Segmented
              value={view}
              onChange={(v) => setView(v as ClusterView)}
              aria-label={t('clustersHub.viewLabel')}
              options={[
                {
                  value: 'list',
                  label: (
                    <Tooltip title={t('clustersHub.viewList')}>
                      <span className="ml-clusters__view-icon" aria-label={t('clustersHub.viewList')}>
                        <Icon icon={LayoutList} variant="action" />
                      </span>
                    </Tooltip>
                  )
                },
                {
                  value: 'cards',
                  label: (
                    <Tooltip title={t('clustersHub.viewCards')}>
                      <span className="ml-clusters__view-icon" aria-label={t('clustersHub.viewCards')}>
                        <Icon icon={LayoutGrid} variant="action" />
                      </span>
                    </Tooltip>
                  )
                },
                {
                  value: 'compact',
                  label: (
                    <Tooltip title={t('clustersHub.viewCompact')}>
                      <span className="ml-clusters__view-icon" aria-label={t('clustersHub.viewCompact')}>
                        <Icon icon={AlignJustify} variant="action" />
                      </span>
                    </Tooltip>
                  )
                }
              ]}
            />
          </div>
        </div>
      </div>

      <div className="ml-cluster-hub-body ml-clusters__body">
        {visible.length === 0 ? (
          <div className="ml-cluster-hub-empty">
            <Empty description={clusters.length === 0 ? t('clustersHub.empty') : t('clustersHub.noMatch')} />
            {clusters.length === 0 ? (
              <Button type="primary" icon={<Icon icon={Plus} variant="action" />} onClick={() => setAddClusterModalOpen(true)}>
                {t('clustersHub.addFirst')}
              </Button>
            ) : null}
          </div>
        ) : view === 'cards' ? (
          groups ? (
            groups.map((group) => {
              const expanded = !collapsed.has(group.id)
              return (
                <section key={group.id} className="ml-clusters__group" aria-label={groupLabel(group.id)}>
                  <GroupToggle
                    group={group}
                    label={groupLabel(group.id)}
                    expanded={expanded}
                    onToggle={() => toggleGroup(group.id)}
                  />
                  {expanded ? (
                    <div id={`ml-cluster-group-${group.id}`} className="ml-clusters__grid">
                      {group.clusters.map((cluster) => (
                        <ClusterCard key={cluster.id} cluster={cluster} searchQuery={search} onEdit={setEditingCluster} />
                      ))}
                    </div>
                  ) : null}
                </section>
              )
            })
          ) : (
            <div className="ml-clusters__grid">
              {visible.map((cluster) => (
                <ClusterCard key={cluster.id} cluster={cluster} searchQuery={search} onEdit={setEditingCluster} />
              ))}
            </div>
          )
        ) : (
          <div role="table" className={`ml-clusters__table${view === 'compact' ? ' is-compact' : ''}${visible.some((c) => c.lastOpenedAt) ? '' : ' no-opened'}`} aria-label={t('clustersHub.title')}>
            <div role="row" className="ml-clusters__row ml-clusters__row--head">
              <div role="columnheader">{t('clustersHub.colCluster')}</div>
              <div role="columnheader">{t('clustersHub.endpoint')}</div>
              <div role="columnheader">{t('clustersHub.colStatus')}</div>
              <div role="columnheader">{t('clustersHub.colDetails')}</div>
              <div role="columnheader">{t('clustersHub.colOpened')}</div>
              <div role="columnheader" aria-label={t('clustersHub.colActions')} />
            </div>
            {groups
              ? groups.map((group) => {
                  const expanded = !collapsed.has(group.id)
                  return (
                    <Fragment key={group.id}>
                      <div role="row" className="ml-clusters__group-row">
                        <div role="cell">
                          <GroupToggle
                            group={group}
                            label={groupLabel(group.id)}
                            expanded={expanded}
                            onToggle={() => toggleGroup(group.id)}
                          />
                        </div>
                      </div>
                      {expanded ? (
                        <div role="rowgroup" id={`ml-cluster-group-${group.id}`} className="ml-clusters__rowgroup">
                          {group.clusters.map((cluster) => (
                            <ClusterRow
                              key={cluster.id}
                              cluster={cluster}
                              searchQuery={search}
                              onEdit={setEditingCluster}
                              compact={view === 'compact'}
                            />
                          ))}
                        </div>
                      ) : null}
                    </Fragment>
                  )
                })
              : visible.map((cluster) => (
                  <ClusterRow
                    key={cluster.id}
                    cluster={cluster}
                    searchQuery={search}
                    onEdit={setEditingCluster}
                    compact={view === 'compact'}
                  />
                ))}
          </div>
        )}
      </div>

      <EditClusterModal cluster={editingCluster} onClose={() => setEditingCluster(null)} />
    </div>
  )
}
