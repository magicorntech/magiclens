import { useMemo, useState } from 'react'
import { Input, Typography } from 'antd'
import { ArrowRight, Boxes, Search, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TopologyApplication, TopologyGraphResponse, TopologyHealth } from '@shared/types/topology'
import { Icon } from '../ui/Icon'
import { StatusBadge, type StatusBadgeVariant } from '../ui/StatusBadge'
import { kindIcon } from './TopologyNodeCard'
import { topologyAge } from './topologyInsights'
import {
  countByHealth,
  filterApplications,
  summarizeApplications,
  type AppHealthFilter,
  type AppSummary
} from './topologyAppsModel'

interface TopologyAppsViewProps {
  graph: TopologyGraphResponse
  onSelectApp: (app: TopologyApplication) => void
}

const HEALTH_VARIANT: Record<TopologyHealth, StatusBadgeVariant> = {
  healthy: 'running',
  degraded: 'warning',
  error: 'failed',
  unknown: 'unknown'
}

const FILTERS: AppHealthFilter[] = ['all', 'error', 'degraded', 'healthy', 'unknown']
const MAX_PIPS = 12
const MAX_PROBLEMS = 2
/** Cards fade in one after another, capped so a long list doesn't keep the user waiting. */
const STAGGER_MS = 35
const MAX_DELAY_MS = 280

function ReplicaMeter({ ready, desired }: { ready: number; desired: number }): React.JSX.Element {
  if (desired > MAX_PIPS) {
    const pct = desired === 0 ? 0 : Math.round((ready / desired) * 100)
    return (
      <span className="ml-topo-app__bar" aria-hidden>
        <span className="ml-topo-app__bar-fill" style={{ width: `${pct}%` }} />
      </span>
    )
  }
  return (
    <span className="ml-topo-app__pips" aria-hidden>
      {Array.from({ length: desired }, (_, i) => (
        <span key={i} className={`ml-topo-app__pip${i < ready ? ' is-ready' : ''}`} />
      ))}
    </span>
  )
}

function AppCard({
  summary,
  index,
  onOpen
}: {
  summary: AppSummary
  index: number
  onOpen: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const { app, replicas, composition, entryPorts, problems, ungrouped } = summary
  const age = topologyAge(app.uptimeHint)
  const replicasShort = replicas !== null && replicas.ready < replicas.desired
  const title = ungrouped ? t('topology.apps.ungrouped') : app.name

  return (
    <button
      type="button"
      className={`ml-topo-app is-${app.health}${ungrouped ? ' is-ungrouped' : ''}`}
      style={{ '--ml-topo-app-delay': `${Math.min(index * STAGGER_MS, MAX_DELAY_MS)}ms` } as React.CSSProperties}
      onClick={onOpen}
      aria-label={t('topology.apps.openInGraph', { name: title })}
    >
      <span className="ml-topo-app__head">
        <span className="ml-topo-app__avatar" aria-hidden>
          <Icon icon={Boxes} variant="detail" />
        </span>
        <span className="ml-topo-app__titles">
          <span className="ml-topo-app__name" title={title}>
            {title}
          </span>
          <span className="ml-topo-app__sub">
            {ungrouped ? t('topology.apps.ungroupedHint') : app.namespace}
          </span>
        </span>
        {ungrouped ? null : (
          <StatusBadge label={t(`topology.health.${app.health}`)} variant={HEALTH_VARIANT[app.health]} />
        )}
      </span>

      {replicas ? (
        <span className="ml-topo-app__replicas">
          <span className="ml-topo-app__label">
            {replicas.source === 'pods' ? t('topology.apps.podsReady') : t('topology.apps.replicas')}
          </span>
          {replicas.desired === 0 ? (
            <span className="ml-topo-app__scaled">{t('topology.apps.scaledToZero')}</span>
          ) : (
            <ReplicaMeter ready={replicas.ready} desired={replicas.desired} />
          )}
          <span className={`ml-topo-app__count${replicasShort ? ' is-short' : ''}`}>
            {replicas.ready}/{replicas.desired}
          </span>
        </span>
      ) : null}

      <span className="ml-topo-app__kinds">
        {composition.map(({ kind, count }) => (
          <span className={`ml-topo-app__kind ml-topo-kind--${kind.toLowerCase()}`}>
              <Icon icon={kindIcon(kind)} variant="micro" />
              <span className="ml-topo-app__kind-count">{count}</span>
              <span>{kind}</span>
            </span>
        ))}
      </span>

      {entryPorts.length > 0 ? (
        <span className="ml-topo-app__ports">
          {entryPorts.slice(0, 4).map((p) => (
            <span key={p} className="ml-topo-app__port">
              {p}
            </span>
          ))}
          {entryPorts.length > 4 ? <span className="ml-topo-app__more">+{entryPorts.length - 4}</span> : null}
        </span>
      ) : null}

      {problems.length > 0 ? (
        <span className={`ml-topo-app__problems is-${problems.some((p) => p.status === 'error') ? 'error' : 'degraded'}`}>
          {problems.slice(0, MAX_PROBLEMS).map((p) => (
            <span key={p.id} className={`ml-topo-app__problem is-${p.status}`}>
              <Icon icon={TriangleAlert} variant="micro" />
              <span className="ml-topo-app__problem-name">{p.name}</span>
              {p.detail ? <span className="ml-topo-app__problem-detail">{p.detail}</span> : null}
            </span>
          ))}
          {problems.length > MAX_PROBLEMS ? (
            <span className="ml-topo-app__more">
              {t('topology.apps.moreProblems', { count: problems.length - MAX_PROBLEMS })}
            </span>
          ) : null}
        </span>
      ) : null}

      <span className="ml-topo-app__foot">
        <span>
          {t('topology.apps.resources', { count: summary.resourceCount })}
          {age !== '—' ? ` · ${t('topology.apps.oldest', { age })}` : ''}
        </span>
        <span className="ml-topo-app__open">
          {t('topology.apps.viewInGraph')}
          <Icon icon={ArrowRight} variant="micro" />
        </span>
      </span>
    </button>
  )
}

export function TopologyAppsView({ graph, onSelectApp }: TopologyAppsViewProps): React.JSX.Element {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [health, setHealth] = useState<AppHealthFilter>('all')

  const all = useMemo(() => summarizeApplications(graph), [graph])
  const counts = useMemo(() => countByHealth(all), [all])
  const apps = useMemo(() => filterApplications(all, query, health), [all, query, health])

  if (all.length === 0) {
    return (
      <div className="ml-topo-empty">
        <Typography.Text type="secondary">{t('topology.apps.empty')}</Typography.Text>
      </div>
    )
  }

  return (
    <div className="ml-topo-apps-wrap">
      <div className="ml-topo-apps-toolbar">
        <div className="ml-topo-apps-search">
          <Input
            allowClear
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('topology.apps.search')}
            prefix={<Icon icon={Search} variant="micro" />}
            className="ml-resource-search ml-search-field"
            aria-label={t('topology.apps.search')}
          />
        </div>
        <div className="ml-topo-apps-filters" role="radiogroup" aria-label={t('topology.apps.filterLabel')}>
          {FILTERS.filter((f) => f === 'all' || counts[f] > 0).map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={health === f}
              className={`ml-topo-apps-filter is-${f}${health === f ? ' is-on' : ''}`}
              onClick={() => setHealth(f)}
            >
              {f === 'all' ? null : <span className="ml-topo-apps-filter__dot" aria-hidden />}
              {f === 'all' ? t('topology.apps.filterAll') : t(`topology.health.${f}`)}
              <span className="ml-topo-apps-filter__count">{f === 'all' ? all.length : counts[f]}</span>
            </button>
          ))}
        </div>
        {apps.length !== all.length ? (
          <Typography.Text type="secondary" className="ml-topo-apps-count">
            {apps.length}/{all.length}
          </Typography.Text>
        ) : null}
      </div>

      {apps.length === 0 ? (
        <div className="ml-topo-empty">
          <Typography.Text type="secondary">{t('topology.apps.noMatch')}</Typography.Text>
        </div>
      ) : (
        <div className="ml-topo-apps">
          {apps.map((summary, i) => (
            <AppCard key={summary.app.id} summary={summary} index={i} onOpen={() => onSelectApp(summary.app)} />
          ))}
        </div>
      )}
    </div>
  )
}
