import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Pagination } from 'antd'
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import { Icon } from '../ui/Icon'
import { StatusBadge, type StatusBadgeVariant } from '../ui/StatusBadge'
import { Widget, WidgetEmpty, type WidgetShell } from './Widget'

/* Building blocks the overview dashboards share: a KPI strip, count tiles, resource rows and
   breakdown bars. Status meaning always comes with a word, never colour alone. */

export type StatusTone = 'success' | 'warning' | 'danger'

/** A slice of a stacked bar; `tone` picks the status solid (or `other` for neutral). */
export interface KpiSegment {
  key: string
  tone: 'running' | 'pending' | 'warning' | 'failed' | 'succeeded' | 'other'
  count: number
  label: string
}

export interface KpiTile {
  key: string
  label: string
  value: ReactNode
  /** Smaller figure after the value, such as "/ 77". */
  of?: ReactNode
  /** Muted word after the figure, such as "controllers". */
  unit?: string
  segments?: KpiSegment[]
  /** Ready share in percent, drawn as a green-over-amber meter. */
  meter?: number
  sub?: ReactNode
  mono?: boolean
  warn?: boolean
  onClick?: () => void
}

export function KpiStripWidget({
  shell,
  status,
  tiles
}: {
  shell: WidgetShell
  status: { label: string; tone: StatusTone; headline: string; sub: ReactNode }
  tiles: KpiTile[]
}): React.JSX.Element {
  const icon = status.tone === 'success' ? CheckCircle2 : status.tone === 'danger' ? XCircle : AlertTriangle
  return (
    <Widget {...shell} flush>
      <div className="ml-kpi">
        <div className={`ml-kpi__tile ml-kpi__status ml-kpi__status--${status.tone}`}>
          <span className="ml-kpi__label">{status.label}</span>
          <span className="ml-kpi__headline">
            <Icon icon={icon} variant="action" />
            {status.headline}
          </span>
          <span className="ml-kpi__sub">{status.sub}</span>
        </div>
        {tiles.map((tile) => {
          const total = tile.segments?.reduce((sum, s) => sum + s.count, 0) ?? 0
          const body = (
            <>
              <span className="ml-kpi__label">{tile.label}</span>
              <span className="ml-kpi__figure">
                <strong>{tile.value}</strong>
                {tile.of !== undefined ? <span>{tile.of}</span> : null}
                {tile.unit ? <em>{tile.unit}</em> : null}
              </span>
              {tile.segments ? (
                <>
                  <span className="ml-kpi__stack" aria-hidden>
                    {total === 0 ? <span style={{ flexGrow: 1 }} /> : null}
                    {tile.segments.map((s) =>
                      s.count > 0 ? <span key={s.key} className={`is-${s.tone}`} style={{ flexGrow: s.count }} /> : null
                    )}
                  </span>
                  <span className="ml-kpi__legend">
                    {tile.segments.map((s) => (
                      <span key={s.key}>
                        <i className={`is-${s.tone}`} />
                        {s.count} {s.label}
                      </span>
                    ))}
                  </span>
                </>
              ) : null}
              {tile.meter !== undefined ? (
                <span className="ml-kpi__meter" aria-hidden>
                  <span style={{ width: `${Math.max(0, Math.min(100, tile.meter))}%` }} />
                </span>
              ) : null}
              {tile.sub !== undefined ? (
                <span className={`ml-kpi__sub${tile.mono ? ' ml-kpi__sub--mono' : ''}`}>{tile.sub}</span>
              ) : null}
            </>
          )
          const cls = `ml-kpi__tile${tile.warn ? ' ml-kpi__tile--warn' : ''}`
          return tile.onClick ? (
            <button key={tile.key} type="button" className={cls} onClick={tile.onClick}>
              {body}
            </button>
          ) : (
            <div key={tile.key} className={cls}>
              {body}
            </div>
          )
        })}
      </div>
    </Widget>
  )
}

export interface CountTile {
  key: string
  label: string
  count: number
  /** How many of them need attention; drawn as the amber share of the bar. */
  bad?: number
  meta?: string
  onClick?: () => void
}

/** One tile per resource kind: count, a healthy/attention bar, a short line. At most three a row. */
export function CountTilesWidget({
  shell,
  hint,
  tiles
}: {
  shell: WidgetShell
  hint?: string
  tiles: CountTile[]
}): React.JSX.Element {
  return (
    <Widget {...shell} hint={hint}>
      <div className="ml-dash-tiles">
        {tiles.map((tile) => {
          const bad = tile.bad ?? 0
          const good = tile.count - bad
          return (
            <button
              key={tile.key}
              type="button"
              className={`ml-dash-tile${bad ? ' has-bad' : ''}`}
              onClick={tile.onClick}
              disabled={!tile.onClick}
            >
              <span className="ml-dash-tile__name">{tile.label}</span>
              <span className="ml-dash-tile__count">{tile.count}</span>
              <span className="ml-dash-tile__bar" aria-hidden>
                {tile.count === 0 ? <span style={{ flexGrow: 1 }} /> : null}
                {good > 0 ? <span className="is-good" style={{ flexGrow: good }} /> : null}
                {bad > 0 ? <span className="is-bad" style={{ flexGrow: bad }} /> : null}
              </span>
              <span className="ml-dash-tile__meta">{tile.meta ?? '—'}</span>
            </button>
          )
        })}
      </div>
    </Widget>
  )
}

export interface ResourceRow {
  key: string
  /** Short kind or category in the first column. */
  tag?: string
  namespace?: string
  name: string
  meta?: ReactNode
  badge?: { label: string; variant: StatusBadgeVariant; detail?: string }
  onClick?: () => void
}

/** Edge-to-edge list of resources, paged once it grows past `pageSize`. */
export function ResourceListWidget({
  shell,
  hint,
  rows,
  empty,
  chip,
  pageSize = 8,
  totalLabel
}: {
  shell: WidgetShell
  hint?: string
  rows: ResourceRow[]
  empty: string
  /** Count chip in the header: 'warn' / 'bad' when rows mean trouble, 'neutral' for plain lists. */
  chip?: 'warn' | 'bad' | 'neutral'
  pageSize?: number
  totalLabel?: (count: number) => string
}): React.JSX.Element {
  const [page, setPage] = useState(1)
  const maxPage = Math.max(1, Math.ceil(rows.length / pageSize))
  useEffect(() => {
    if (page > maxPage) setPage(maxPage)
  }, [page, maxPage])
  const paged = rows.slice((page - 1) * pageSize, page * pageSize)
  const hasTag = rows.some((r) => r.tag)
  const chipNode =
    chip === undefined ? undefined : (
      <span
        className={`ml-widget-chip${rows.length === 0 ? ' ml-widget-chip--good' : chip === 'neutral' ? '' : ` ml-widget-chip--${chip}`}`}
      >
        {rows.length}
      </span>
    )

  return (
    <Widget {...shell} hint={hint} flush stat={chipNode}>
      {rows.length === 0 ? (
        <WidgetEmpty>{empty}</WidgetEmpty>
      ) : (
        <>
          <div className="ml-dash-rows">
            {paged.map((row) => (
              <button
                key={row.key}
                type="button"
                className={`ml-dash-row${hasTag ? '' : ' ml-dash-row--untagged'}`}
                onClick={row.onClick}
                disabled={!row.onClick}
                title={row.namespace ? `${row.namespace}/${row.name}` : row.name}
              >
                {hasTag ? <span className="ml-dash-row__kind">{row.tag}</span> : null}
                <span className="ml-dash-row__name">
                  {row.namespace ? <span className="ml-dash-row__ns">{row.namespace}/</span> : null}
                  {row.name}
                </span>
                {row.meta !== undefined ? <span className="ml-dash-row__meta">{row.meta}</span> : <span />}
                {row.badge ? (
                  <StatusBadge label={row.badge.label} variant={row.badge.variant} detail={row.badge.detail} />
                ) : (
                  <span />
                )}
              </button>
            ))}
          </div>
          {rows.length > pageSize ? (
            <Pagination
              className="ml-dash-pagination"
              size="small"
              simple
              current={page}
              pageSize={pageSize}
              total={rows.length}
              showTotal={totalLabel}
              onChange={setPage}
            />
          ) : null}
        </>
      )}
    </Widget>
  )
}

export interface BarRow {
  key: string
  label: string
  value: number
  /** Part of `value` that needs attention, drawn in amber after the rest. */
  bad?: number
  /** Text on the right; defaults to the value. */
  display?: string
}

/** Horizontal bars, longest first, scaled to the largest row. */
export function BarsWidget({
  shell,
  hint,
  rows,
  empty,
  mono = true
}: {
  shell: WidgetShell
  hint?: string
  rows: BarRow[]
  empty: string
  /** Labels are identifiers (namespaces, classes) and use the mono face. */
  mono?: boolean
}): React.JSX.Element {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <Widget {...shell} hint={hint}>
      {rows.length === 0 ? (
        <WidgetEmpty>{empty}</WidgetEmpty>
      ) : (
        <div className="ml-dash-bars">
          {rows.map((row) => {
            const bad = Math.min(row.bad ?? 0, row.value)
            return (
              <div key={row.key} className="ml-dash-bars__row" title={`${row.label}: ${row.display ?? row.value}`}>
                <span className={`ml-dash-bars__label${mono ? '' : ' ml-dash-bars__label--text'}`}>{row.label}</span>
                <span className="ml-dash-bars__track" aria-hidden>
                  <span className="is-good" style={{ width: `${((row.value - bad) / max) * 100}%` }} />
                  {bad > 0 ? <span className="is-bad" style={{ width: `${(bad / max) * 100}%` }} /> : null}
                </span>
                <span className="ml-dash-bars__value">{row.display ?? row.value}</span>
              </div>
            )
          })}
        </div>
      )}
    </Widget>
  )
}

/** Count of items per value of `pick`, largest first. */
export function countBy<T>(items: T[], pick: (item: T) => string, limit = 12): { label: string; count: number }[] {
  const map = new Map<string, number>()
  for (const item of items) {
    const key = pick(item) || '—'
    map.set(key, (map.get(key) ?? 0) + 1)
  }
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}
