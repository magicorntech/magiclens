import { useMemo, useState } from 'react'
import { Button, Dropdown, Empty, Input, Pagination, Popconfirm, Select } from 'antd'
import type { MenuProps } from 'antd'
import { BellOff, ChevronDown, Search, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isAlertSnoozed, LOCAL_ALERT_TYPES, type AlertHistoryEntry, type AlertSnooze } from '@shared/localAlerts'
import { useLocalAlertsStore } from '../../stores/localAlertsStore'
import { Icon } from '../ui/Icon'
import { StatusBadge } from '../ui/StatusBadge'
import './alertHistory.css'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
/** Far-future sentinel the store and isAlertSnoozed treat as "until this alert clears". */
const SNOOZE_UNTIL_CLEARED = '2099-01-01T00:00:00.000Z'
const PAGE_SIZES = [10, 20, 50]

type StatusFilter = 'active' | 'cleared' | 'all'
type SnoozeChoice = 'hour' | 'day' | 'cleared'

function untilFor(choice: SnoozeChoice): string {
  if (choice === 'hour') return new Date(Date.now() + HOUR_MS).toISOString()
  if (choice === 'day') return new Date(Date.now() + DAY_MS).toISOString()
  return SNOOZE_UNTIL_CLEARED
}

function formatTime(iso: string | null | undefined): string {
  const ms = iso ? Date.parse(iso) : NaN
  return Number.isFinite(ms) ? new Date(ms).toLocaleString() : '—'
}

function isUntilCleared(until: string): boolean {
  return Date.parse(until) >= Date.parse('2090-01-01T00:00:00.000Z')
}

function matchingSnooze(snoozes: AlertSnooze[], entry: AlertHistoryEntry, nowMs: number): AlertSnooze | undefined {
  return snoozes.find((snooze) => isAlertSnoozed([snooze], entry, nowMs))
}

const sortTime = (entry: AlertHistoryEntry): number => Date.parse(entry.clearedAt ?? entry.lastSeen) || 0

/**
 * Alert history with filters (text, cluster, type, active/cleared), pagination and bulk actions.
 * The list used to render every entry ever seen in one column under Settings.
 */
export function AlertHistoryPanel(): React.JSX.Element {
  const { t } = useTranslation()
  const history = useLocalAlertsStore((s) => s.history)
  const snoozes = useLocalAlertsStore((s) => s.snoozes)
  const snooze = useLocalAlertsStore((s) => s.snooze)
  const snoozeMany = useLocalAlertsStore((s) => s.snoozeMany)
  const unsnooze = useLocalAlertsStore((s) => s.unsnooze)
  const clearHistory = useLocalAlertsStore((s) => s.clearHistory)

  const [query, setQuery] = useState('')
  const [cluster, setCluster] = useState<string>('')
  const [type, setType] = useState<string>('')
  const [status, setStatus] = useState<StatusFilter>('active')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0])
  const nowMs = Date.now()

  const activeCount = useMemo(() => history.filter((e) => e.clearedAt == null).length, [history])
  const clearedCount = history.length - activeCount

  const clusters = useMemo(
    () =>
      [...new Map(history.map((e) => [e.clusterId, e.clusterName || e.clusterId])).entries()].sort((a, b) =>
        a[1].localeCompare(b[1])
      ),
    [history]
  )

  // Text, cluster and type narrow the list; the status filter is applied after, so its counts
  // always describe what the other filters left.
  const narrowed = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return history.filter(
      (e) =>
        (!cluster || e.clusterId === cluster) &&
        (!type || e.type === type) &&
        (!needle ||
          [e.title, e.body, e.clusterName, e.name, e.namespace].some((v) => v?.toLowerCase().includes(needle)))
    )
  }, [history, query, cluster, type])

  const counts = useMemo(() => {
    const active = narrowed.filter((e) => e.clearedAt == null).length
    return { active, cleared: narrowed.length - active, all: narrowed.length }
  }, [narrowed])

  const visible = useMemo(() => {
    const rows = narrowed.filter((e) =>
      status === 'all' ? true : status === 'active' ? e.clearedAt == null : e.clearedAt != null
    )
    // Active first, then most recent.
    return rows.sort(
      (a, b) => Number(a.clearedAt != null) - Number(b.clearedAt != null) || sortTime(b) - sortTime(a)
    )
  }, [narrowed, status])

  const lastPage = Math.max(1, Math.ceil(visible.length / pageSize))
  const current = Math.min(page, lastPage)
  const pageRows = visible.slice((current - 1) * pageSize, current * pageSize)
  const visibleActive = visible.filter((e) => e.clearedAt == null)

  const resetPage = <T,>(setter: (v: T) => void) => (value: T): void => {
    setter(value)
    setPage(1)
  }

  const snoozeMenu = (onPick: (choice: SnoozeChoice) => void): MenuProps => ({
    items: [
      { key: 'hour', label: t('settings.alerts.snoozeHour') },
      { key: 'day', label: t('settings.alerts.snoozeDay') },
      { key: 'cleared', label: t('settings.alerts.snoozeCleared') }
    ],
    onClick: ({ key }) => onPick(key as SnoozeChoice)
  })

  const statusOptions: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'active', label: t('settings.alerts.activeTitle'), count: counts.active },
    { key: 'cleared', label: t('settings.alerts.clearedTitle'), count: counts.cleared },
    { key: 'all', label: t('settings.alerts.filterAll'), count: counts.all }
  ]

  return (
    <div className="ml-alert-history">
      <div className="ml-alert-history__toolbar">
        <Input
          size="small"
          allowClear
          className="ml-alert-history__search"
          prefix={<Icon icon={Search} variant="micro" />}
          placeholder={t('settings.alerts.search')}
          value={query}
          onChange={(e) => resetPage(setQuery)(e.target.value)}
        />
        <Select
          size="small"
          className="ml-alert-history__select"
          value={cluster}
          onChange={resetPage(setCluster)}
          popupMatchSelectWidth={false}
          options={[
            { value: '', label: t('settings.alerts.allClusters') },
            ...clusters.map(([id, name]) => ({ value: id, label: name }))
          ]}
        />
        <Select
          size="small"
          className="ml-alert-history__select"
          value={type}
          onChange={resetPage(setType)}
          popupMatchSelectWidth={false}
          options={[
            { value: '', label: t('settings.alerts.allTypes') },
            ...LOCAL_ALERT_TYPES.map((value) => ({ value, label: t(`settings.alerts.types.${value}`) }))
          ]}
        />
      </div>

      <div className="ml-alert-history__bar">
        <div className="ml-alert-history__status" role="group" aria-label={t('settings.alerts.historyTitle')}>
          {statusOptions.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={status === option.key}
              className={status === option.key ? 'is-active' : undefined}
              onClick={() => resetPage(setStatus)(option.key)}
            >
              {option.label}
              <strong>{option.count}</strong>
            </button>
          ))}
        </div>
        <div className="ml-alert-history__bulk">
          <Dropdown
            trigger={['click']}
            disabled={visibleActive.length === 0}
            menu={snoozeMenu((choice) => snoozeMany(visibleActive, untilFor(choice)))}
          >
            <Button size="small" icon={<Icon icon={BellOff} variant="micro" />}>
              {t('settings.alerts.snoozeAll', { count: visibleActive.length })}
              <Icon icon={ChevronDown} variant="micro" />
            </Button>
          </Dropdown>
          <Popconfirm
            title={t('settings.alerts.clearHistoryTitle', { count: clearedCount })}
            description={t('settings.alerts.clearHistoryBody')}
            okText={t('settings.alerts.clearHistory')}
            okButtonProps={{ danger: true }}
            cancelText={t('common.cancel')}
            disabled={clearedCount === 0}
            onConfirm={() => {
              clearHistory()
              setPage(1)
            }}
          >
            <Button size="small" danger icon={<Icon icon={Trash2} variant="micro" />} disabled={clearedCount === 0}>
              {t('settings.alerts.clearHistory')}
            </Button>
          </Popconfirm>
        </div>
      </div>

      {pageRows.length === 0 ? (
        <Empty
          className="ml-alert-history__empty"
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            history.length === 0
              ? t('settings.alerts.activeEmpty')
              : narrowed.length === 0
                ? t('settings.alerts.noMatch')
                : status === 'cleared'
                  ? t('settings.alerts.clearedEmpty')
                  : t('settings.alerts.activeEmpty')
          }
        />
      ) : (
        <ul className="ml-alert-history__list">
          {pageRows.map((entry) => {
            const isActive = entry.clearedAt == null
            const snoozed = isActive ? matchingSnooze(snoozes, entry, nowMs) : undefined
            const snoozeNote = !snoozed
              ? null
              : isUntilCleared(snoozed.until)
                ? t('settings.alerts.snoozedUntilCleared')
                : t('settings.alerts.snoozedUntil', { until: formatTime(snoozed.until) })
            return (
              <li key={`${entry.clusterId}:${entry.id}`} className={`ml-alert-history__row${isActive ? '' : ' is-cleared'}`}>
                <StatusBadge
                  label={entry.severity === 'error' ? t('settings.alerts.severityError') : t('settings.alerts.severityWarning')}
                  variant={!isActive ? 'default' : entry.severity === 'error' ? 'failed' : 'warning'}
                />
                <div className="ml-alert-history__body">
                  <span className="ml-alert-history__title" title={entry.title}>
                    {entry.title}
                  </span>
                  <span className="ml-alert-history__meta">
                    <span className="ml-alert-history__cluster">{entry.clusterName}</span>
                    <span>{t(`settings.alerts.types.${entry.type}`)}</span>
                    <span>
                      {isActive
                        ? t('settings.alerts.since', { time: formatTime(entry.firstSeen) })
                        : t('settings.alerts.clearedAt', { time: formatTime(entry.clearedAt) })}
                    </span>
                    {snoozeNote ? <span className="ml-alert-history__snoozed">{snoozeNote}</span> : null}
                  </span>
                </div>
                {isActive ? (
                  <div className="ml-alert-history__actions">
                    {snoozed ? (
                      <Button size="small" type="text" onClick={() => unsnooze(entry.id, entry.clusterId)}>
                        {t('settings.alerts.unsnooze')}
                      </Button>
                    ) : null}
                    <Dropdown trigger={['click']} menu={snoozeMenu((choice) => snooze(entry, untilFor(choice)))}>
                      <Button size="small">
                        {t('settings.alerts.snooze')}
                        <Icon icon={ChevronDown} variant="micro" />
                      </Button>
                    </Dropdown>
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      {visible.length > PAGE_SIZES[0] ? (
        <div className="ml-alert-history__footer">
          <span>{t('settings.alerts.total', { count: visible.length })}</span>
          <Pagination
            size="small"
            current={current}
            pageSize={pageSize}
            total={visible.length}
            pageSizeOptions={PAGE_SIZES}
            showSizeChanger
            onChange={(next, size) => {
              setPage(size !== pageSize ? 1 : next)
              setPageSize(size)
            }}
          />
        </div>
      ) : null}
    </div>
  )
}
