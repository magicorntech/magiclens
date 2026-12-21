import { useEffect, useMemo, useState } from 'react'
import { Pagination } from 'antd'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, RotateCw, XCircle } from 'lucide-react'
import type { ResourceFocus } from '@shared/types/navigation'
import type { ResourceListItem } from '@shared/types/resource'
import type { ResourceKind } from '@shared/resourceKinds'
import { Icon } from '../../ui/Icon'
import { StatusBadge, statusTextToVariant } from '../../ui/StatusBadge'
import { Widget, WidgetEmpty, type WidgetShell } from '../../Dashboard/Widget'
import { TABLE_PAGE_SIZE_OPTIONS } from '../../../utils/tablePagination'
import { useTablePageSizeStore } from '../../../stores/tablePageSizeStore'
import {
  WORKLOAD_KINDS,
  isUnhealthy,
  podPhase,
  restartsOf,
  type NamespaceRow,
  type PodPhase,
  type ProblemWorkload,
  type ReplicaGap,
  type WorkloadLists
} from './workloadsModel'

type Navigate = (focus: ResourceFocus, item?: ResourceListItem) => void

const focusOf = (kind: ResourceKind, item: ResourceListItem): ResourceFocus => ({
  kind,
  namespace: item.namespace,
  name: item.name
})

function qualified(item: ResourceListItem): string {
  return item.namespace ? `${item.namespace}/${item.name}` : item.name
}

/* ── Health strip ─────────────────────────────────────────────────────────────── */

export function WorkloadHealthWidget({
  shell,
  lists,
  unhealthy,
  replicas,
  restartPods,
  onOpenKind,
  onNavigate
}: {
  shell: WidgetShell
  lists: WorkloadLists
  unhealthy: ProblemWorkload[]
  replicas: { ready: number; desired: number; gaps: ReplicaGap[] }
  restartPods: ResourceListItem[]
  onOpenKind: (kind: ResourceKind) => void
  onNavigate: Navigate
}): React.JSX.Element {
  const { t } = useTranslation()
  const total = WORKLOAD_KINDS.reduce((sum, k) => sum + lists[k].length, 0)
  const healthy = total - unhealthy.length
  const failing = unhealthy.some(({ item }) => /fail|error|crash|backoff/i.test(`${item.statusText} ${item.statusDetail ?? ''}`))
  const tone = unhealthy.length === 0 ? 'success' : failing ? 'danger' : 'warning'
  const phases = countPhases(lists.Pods)
  const podTotal = lists.Pods.length
  const replicaPct = replicas.desired > 0 ? Math.round((replicas.ready / replicas.desired) * 100) : 100

  return (
    <Widget {...shell} flush>
      <div className="ml-kpi">
        <div className={`ml-kpi__tile ml-kpi__status ml-kpi__status--${tone}`}>
          <span className="ml-kpi__label">{t('workloadsOverview.widgets.status')}</span>
          <span className="ml-kpi__headline">
            <Icon icon={tone === 'success' ? CheckCircle2 : tone === 'danger' ? XCircle : AlertTriangle} variant="action" />
            {tone === 'success' ? t('workloadsOverview.widgets.allHealthy') : t('workloadsOverview.widgets.needsAttention')}
          </span>
          <span className="ml-kpi__sub">
            {unhealthy.length === 0
              ? t('workloadsOverview.widgets.noneUnhealthy')
              : t('workloadsOverview.widgets.unhealthyOf', { count: unhealthy.length, total })}
          </span>
        </div>

        <button
          type="button"
          className="ml-kpi__tile"
          onClick={() => (unhealthy[0] ? onNavigate(focusOf(unhealthy[0].kind, unhealthy[0].item), unhealthy[0].item) : onOpenKind('Deployments'))}
        >
          <span className="ml-kpi__label">{t('workloadsOverview.widgets.workloads')}</span>
          <span className="ml-kpi__figure">
            <strong>{total}</strong>
            <em>{t('workloadsOverview.widgets.controllers')}</em>
          </span>
          <span className="ml-kpi__stack" aria-hidden>
            {total === 0 ? <span className="is-empty" style={{ flexGrow: 1 }} /> : null}
            {healthy > 0 ? <span className="is-running" style={{ flexGrow: healthy }} /> : null}
            {unhealthy.length > 0 ? <span className="is-warning" style={{ flexGrow: unhealthy.length }} /> : null}
          </span>
          <span className="ml-kpi__legend">
            <span><i className="is-running" />{healthy} {t('workloadsOverview.healthy').toLowerCase()}</span>
            <span><i className="is-warning" />{unhealthy.length} {t('workloadsOverview.unhealthy').toLowerCase()}</span>
          </span>
        </button>

        <button
          type="button"
          className={`ml-kpi__tile${replicas.gaps.length ? ' ml-kpi__tile--warn' : ''}`}
          onClick={() => (replicas.gaps[0] ? onNavigate(focusOf(replicas.gaps[0].kind, replicas.gaps[0].item), replicas.gaps[0].item) : onOpenKind('Deployments'))}
        >
          <span className="ml-kpi__label">{t('workloadsOverview.widgets.replicas')}</span>
          <span className="ml-kpi__figure">
            <strong>{replicas.ready}</strong>
            <span>/ {replicas.desired}</span>
            <em>{t('workloadsOverview.widgets.readyWord')}</em>
          </span>
          <span className="ml-kpi__meter" aria-hidden>
            <span style={{ width: `${replicaPct}%` }} />
          </span>
          <span className="ml-kpi__sub">
            {replicas.gaps.length
              ? t('workloadsOverview.widgets.short', { count: replicas.gaps.length })
              : t('workloadsOverview.widgets.allReplicas')}
          </span>
        </button>

        <button type="button" className="ml-kpi__tile" onClick={() => onOpenKind('Pods')}>
          <span className="ml-kpi__label">{t('workloadsOverview.widgets.pods')}</span>
          <span className="ml-kpi__figure">
            <strong>{podTotal}</strong>
            <em>{t('workloadsOverview.widgets.inCluster')}</em>
          </span>
          <span className="ml-kpi__stack" aria-hidden>
            {podTotal === 0 ? <span className="is-empty" style={{ flexGrow: 1 }} /> : null}
            {PHASES.map((p) => (phases[p] > 0 ? <span key={p} className={`is-${p}`} style={{ flexGrow: phases[p] }} /> : null))}
          </span>
          <span className="ml-kpi__legend">
            <span><i className="is-running" />{phases.running} {t('workloadsOverview.phase.running').toLowerCase()}</span>
            <span><i className="is-pending" />{phases.pending} {t('workloadsOverview.phase.pending').toLowerCase()}</span>
            <span><i className="is-failed" />{phases.failed} {t('workloadsOverview.phase.failed').toLowerCase()}</span>
          </span>
        </button>

        <button
          type="button"
          className={`ml-kpi__tile${restartPods.length ? ' ml-kpi__tile--warn' : ''}`}
          onClick={() => (restartPods[0] ? onNavigate(focusOf('Pods', restartPods[0]), restartPods[0]) : onOpenKind('Pods'))}
        >
          <span className="ml-kpi__label">{t('workloadsOverview.widgets.restarting')}</span>
          <span className="ml-kpi__figure">
            <strong>{restartPods.length}</strong>
            <em>{t('workloadsOverview.widgets.podsOver', { count: 5 })}</em>
          </span>
          <span className="ml-kpi__sub ml-kpi__sub--mono">
            {restartPods[0] ? (
              <>
                <Icon icon={RotateCw} variant="micro" />
                {restartPods[0].name} · {restartsOf(restartPods[0])}
              </>
            ) : (
              t('workloadsOverview.noRestarts')
            )}
          </span>
        </button>
      </div>
    </Widget>
  )
}

/* ── Kinds ────────────────────────────────────────────────────────────────────── */

export function WorkloadKindsWidget({
  shell,
  lists,
  onOpenKind
}: {
  shell: WidgetShell
  lists: WorkloadLists
  onOpenKind: (kind: ResourceKind) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Widget {...shell} hint={t('workloadsOverview.widgets.kindsHint')}>
      <div className="ml-dash-tiles">
        {WORKLOAD_KINDS.map((kind) => {
          const items = lists[kind]
          const bad = items.filter(isUnhealthy).length
          const good = items.length - bad
          return (
            <button key={kind} type="button" className={`ml-dash-tile${bad ? ' has-bad' : ''}`} onClick={() => onOpenKind(kind)}>
              <span className="ml-dash-tile__name">{t(`workloadsOverview.kinds.${kind}`)}</span>
              <span className="ml-dash-tile__count">{items.length}</span>
              <span className="ml-dash-tile__bar" aria-hidden>
                {items.length === 0 ? <span className="is-empty" style={{ flexGrow: 1 }} /> : null}
                {good > 0 ? <span className="is-good" style={{ flexGrow: good }} /> : null}
                {bad > 0 ? <span className="is-bad" style={{ flexGrow: bad }} /> : null}
              </span>
              <span className="ml-dash-tile__meta">
                {bad > 0 ? t('workloadsOverview.widgets.unhealthyCount', { count: bad }) : items.length ? t('workloadsOverview.widgets.allOk') : '—'}
              </span>
            </button>
          )
        })}
      </div>
    </Widget>
  )
}

/* ── Pod phases donut ─────────────────────────────────────────────────────────── */

const PHASES: PodPhase[] = ['running', 'pending', 'succeeded', 'failed', 'other']

function countPhases(pods: ResourceListItem[]): Record<PodPhase, number> {
  const out: Record<PodPhase, number> = { running: 0, pending: 0, succeeded: 0, failed: 0, other: 0 }
  for (const p of pods) out[podPhase(p.statusText)] += 1
  return out
}

export function PodPhasesWidget({
  shell,
  pods,
  onOpenPods
}: {
  shell: WidgetShell
  pods: ResourceListItem[]
  onOpenPods: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const counts = useMemo(() => countPhases(pods), [pods])
  const total = pods.length
  const r = 38
  const c = 2 * Math.PI * r
  const shown = PHASES.filter((p) => counts[p] > 0)
  const gap = shown.length > 1 ? 1.2 : 0
  let offset = 0
  return (
    <Widget {...shell}>
      <div className="ml-donut">
        <button type="button" className="ml-donut__chart" onClick={onOpenPods} aria-label={shell.title}>
          <svg viewBox="0 0 100 100" aria-hidden>
            <circle className="ml-donut__track" cx="50" cy="50" r={r} />
            {shown.map((p) => {
              const len = (counts[p] / total) * c
              const el = (
                <circle
                  key={p}
                  className={`ml-donut__seg ml-donut__seg--${p}`}
                  cx="50"
                  cy="50"
                  r={r}
                  strokeDasharray={`${Math.max(0.6, len - gap)} ${c}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 50 50)"
                />
              )
              offset += len
              return el
            })}
          </svg>
          <span className="ml-donut__center">
            <strong>{total}</strong>
            <small>{t('workloadsOverview.widgets.pods').toLowerCase()}</small>
          </span>
        </button>
        <ul className="ml-donut__legend">
          {PHASES.map((p) => (
            <li key={p}>
              <button type="button" className={counts[p] === 0 ? 'is-zero' : undefined} onClick={onOpenPods}>
                <span className={`ml-donut__dot ml-donut__dot--${p}`} aria-hidden />
                <span className="ml-donut__label">{t(`workloadsOverview.phase.${p}`)}</span>
                <strong>{counts[p]}</strong>
                <span className="ml-donut__share">{total > 0 ? `${Math.round((counts[p] / total) * 100)}%` : '—'}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Widget>
  )
}

/* ── Problems ─────────────────────────────────────────────────────────────────── */

export function ProblemsWidget({
  shell,
  problems,
  onNavigate
}: {
  shell: WidgetShell
  problems: ProblemWorkload[]
  onNavigate: Navigate
}): React.JSX.Element {
  const { t } = useTranslation()
  const defaultPageSize = useTablePageSizeStore((s) => s.pageSize)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(Math.min(defaultPageSize, 10))
  const maxPage = Math.max(1, Math.ceil(problems.length / pageSize))
  useEffect(() => {
    if (page > maxPage) setPage(maxPage)
  }, [page, maxPage])
  const paged = problems.slice((page - 1) * pageSize, page * pageSize)

  return (
    <Widget
      {...shell}
      flush
      stat={
        problems.length ? <span className="ml-widget-chip ml-widget-chip--warn">{problems.length}</span> : <span className="ml-widget-chip ml-widget-chip--good">0</span>
      }
    >
      {problems.length === 0 ? (
        <WidgetEmpty>{t('workloadsOverview.noProblems')}</WidgetEmpty>
      ) : (
        <>
          <div className="ml-dash-rows">
            {paged.map(({ kind, item }) => (
              <button key={`${kind}-${item.id}`} type="button" className="ml-dash-row" onClick={() => onNavigate(focusOf(kind, item), item)}>
                <span className="ml-dash-row__kind">{t(`workloadsOverview.kindsShort.${kind}`, { defaultValue: kind })}</span>
                <span className="ml-dash-row__name">
                  {item.namespace ? <span className="ml-dash-row__ns">{item.namespace}/</span> : null}
                  {item.name}
                </span>
                {item.columns.ready ? <span className="ml-dash-row__meta">{item.columns.ready}</span> : <span />}
                <StatusBadge label={item.statusText} variant={statusTextToVariant(item.statusText)} detail={item.statusDetail} />
              </button>
            ))}
          </div>
          {problems.length > pageSize ? (
            <Pagination
              className="ml-dash-pagination"
              size="small"
              current={page}
              pageSize={pageSize}
              total={problems.length}
              showSizeChanger
              pageSizeOptions={[...new Set([10, ...TABLE_PAGE_SIZE_OPTIONS.map(Number)])].sort((a, b) => a - b).map(String)}
              showTotal={(n) => t('workloadsOverview.problemsTotal', { count: n })}
              onChange={(p, size) => {
                setPage(p)
                if (size !== pageSize) setPageSize(size)
              }}
            />
          ) : null}
        </>
      )}
    </Widget>
  )
}

/* ── Replica readiness ────────────────────────────────────────────────────────── */

export function ReplicaReadinessWidget({
  shell,
  gaps,
  onNavigate
}: {
  shell: WidgetShell
  gaps: ReplicaGap[]
  onNavigate: Navigate
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Widget {...shell} hint={t('workloadsOverview.widgets.replicasHint')}>
      {gaps.length === 0 ? (
        <WidgetEmpty>{t('workloadsOverview.widgets.allReplicas')}</WidgetEmpty>
      ) : (
        <ol className="ml-wl-gaps">
          {gaps.slice(0, 8).map((g) => (
            <li key={`${g.kind}-${g.item.id}`}>
              <button type="button" onClick={() => onNavigate(focusOf(g.kind, g.item), g.item)} title={qualified(g.item)}>
                <span className="ml-wl-gaps__name">{g.item.name}</span>
                <span className="ml-wl-gaps__value">
                  {g.ready}
                  <span>/{g.desired}</span>
                </span>
                <span className="ml-wl-gaps__track" aria-hidden>
                  <span style={{ width: `${g.desired > 0 ? (g.ready / g.desired) * 100 : 0}%` }} />
                </span>
                <span className="ml-wl-gaps__meta">
                  {t(`workloadsOverview.kindsShort.${g.kind}`, { defaultValue: g.kind })} · {g.item.namespace}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </Widget>
  )
}

/* ── By namespace ─────────────────────────────────────────────────────────────── */

export function NamespaceSpreadWidget({ shell, rows }: { shell: WidgetShell; rows: NamespaceRow[] }): React.JSX.Element {
  const { t } = useTranslation()
  const max = Math.max(1, ...rows.map((r) => r.healthy + r.unhealthy))
  return (
    <Widget {...shell} hint={t('workloadsOverview.widgets.nsHint')}>
      {rows.length === 0 ? (
        <WidgetEmpty>{t('workloadsOverview.empty')}</WidgetEmpty>
      ) : (
        <div className="ml-dash-bars">
          {rows.map((row) => {
            const total = row.healthy + row.unhealthy
            return (
              <div key={row.ns} className="ml-dash-bars__row" title={`${row.ns}: ${total}`}>
                <span className="ml-dash-bars__label">{row.ns}</span>
                <span className="ml-dash-bars__track" aria-hidden>
                  <span className="is-good" style={{ width: `${(row.healthy / max) * 100}%` }} />
                  {row.unhealthy > 0 ? <span className="is-bad" style={{ width: `${(row.unhealthy / max) * 100}%` }} /> : null}
                </span>
                <span className="ml-dash-bars__value">{total}</span>
              </div>
            )
          })}
        </div>
      )}
    </Widget>
  )
}

/* ── Restarts ─────────────────────────────────────────────────────────────────── */

export function RestartsWidget({
  shell,
  pods,
  onNavigate
}: {
  shell: WidgetShell
  pods: ResourceListItem[]
  onNavigate: Navigate
}): React.JSX.Element {
  const { t } = useTranslation()
  const top = Math.max(1, ...pods.map(restartsOf))
  return (
    <Widget {...shell} hint={t('workloadsOverview.widgets.restartsHint', { count: 5 })}>
      {pods.length === 0 ? (
        <WidgetEmpty>{t('workloadsOverview.noRestarts')}</WidgetEmpty>
      ) : (
        <ol className="ml-top-list ml-top-list--restarts">
          {pods.slice(0, 8).map((pod, i) => (
            <li key={pod.id}>
              <button type="button" onClick={() => onNavigate(focusOf('Pods', pod), pod)} title={qualified(pod)}>
                <span className="ml-top-list__rank">{i + 1}</span>
                <span className="ml-top-list__name">{pod.name}</span>
                <span className="ml-top-list__value">{t('workloadsOverview.restarts', { count: restartsOf(pod) })}</span>
                <span className="ml-top-list__bar" aria-hidden>
                  <span style={{ width: `max(${(restartsOf(pod) / top) * 100}%, 3px)` }} />
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </Widget>
  )
}

/* ── Jobs ─────────────────────────────────────────────────────────────────────── */

export function JobsWidget({
  shell,
  jobs,
  cronJobs,
  onOpenKind,
  onNavigate
}: {
  shell: WidgetShell
  jobs: ResourceListItem[]
  cronJobs: ResourceListItem[]
  onOpenKind: (kind: ResourceKind) => void
  onNavigate: Navigate
}): React.JSX.Element {
  const { t } = useTranslation()
  const complete = jobs.filter((j) => j.statusText === 'Complete').length
  const failed = jobs.filter((j) => j.statusText === 'Failed')
  const running = jobs.length - complete - failed.length
  const suspended = cronJobs.filter((c) => c.statusText === 'Suspended').length
  return (
    <Widget {...shell}>
      <div className="ml-wl-jobs">
        <button type="button" className="ml-wl-jobs__block" onClick={() => onOpenKind('Jobs')}>
          <span className="ml-wl-jobs__title">{t('workloadsOverview.kinds.Jobs')}</span>
          <span className="ml-kpi__stack" aria-hidden>
            {jobs.length === 0 ? <span className="is-empty" style={{ flexGrow: 1 }} /> : null}
            {complete > 0 ? <span className="is-succeeded" style={{ flexGrow: complete }} /> : null}
            {running > 0 ? <span className="is-pending" style={{ flexGrow: running }} /> : null}
            {failed.length > 0 ? <span className="is-failed" style={{ flexGrow: failed.length }} /> : null}
          </span>
          <span className="ml-kpi__legend">
            <span><i className="is-succeeded" />{complete} {t('workloadsOverview.widgets.complete')}</span>
            <span><i className="is-pending" />{running} {t('workloadsOverview.widgets.running')}</span>
            <span><i className="is-failed" />{failed.length} {t('workloadsOverview.widgets.failed')}</span>
          </span>
        </button>
        <button type="button" className="ml-wl-jobs__block" onClick={() => onOpenKind('CronJobs')}>
          <span className="ml-wl-jobs__title">{t('workloadsOverview.kinds.CronJobs')}</span>
          <span className="ml-wl-jobs__figures">
            <span>
              <strong>{cronJobs.length - suspended}</strong> {t('workloadsOverview.widgets.active')}
            </span>
            <span>
              <strong>{suspended}</strong> {t('workloadsOverview.widgets.suspended')}
            </span>
          </span>
        </button>
      </div>
      {failed.length > 0 ? (
        <ul className="ml-wl-failed">
          {failed.slice(0, 4).map((job) => (
            <li key={job.id}>
              <button type="button" onClick={() => onNavigate(focusOf('Jobs', job), job)} title={qualified(job)}>
                <StatusBadge label={job.statusText} variant="failed" />
                <span className="ml-wl-failed__name">{qualified(job)}</span>
                <span className="ml-wl-failed__meta">{job.columns.completions}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Widget>
  )
}
