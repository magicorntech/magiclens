import { useMemo, useState } from 'react'
import { Button, Input, Popover, Select, Tooltip } from 'antd'
import dayjs from 'dayjs'
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  ChevronDown,
  CircleAlert,
  Search,
  SearchX,
  Sparkles,
  Trash2,
  TriangleAlert,
  X
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { NotesInboxItem } from '@shared/types/notes'
import type { ResourceKind } from '@shared/resourceKinds'
import { RESOURCE_KINDS } from '@shared/resourceKinds'
import { Icon } from '../ui/Icon'
import { useNotesStore } from '../../stores/notesStore'
import { useClusterStore } from '../../stores/clusterStore'
import { useSharedClockTick } from '../../hooks/useSharedClockTick'

const KIND_SET = new Set<string>(RESOURCE_KINDS)
const SPARKS_GROUP = '__sparks__'

type KindFilter = 'all' | 'error' | 'warning' | 'sparks'

interface InboxGroup {
  key: string
  name: string
  status?: string
  items: NotesInboxItem[]
  unread: number
}

function isSpark(item: NotesInboxItem): boolean {
  return item.source !== 'cluster'
}

function matchesKind(item: NotesInboxItem, filter: KindFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'sparks') return isSpark(item)
  // Older cluster items have no severity: count them as warnings rather than hide them.
  return !isSpark(item) && (item.severity ?? 'warning') === filter
}

/**
 * Alert titles read "<resource> restarted 5854 times". The resource gets its own line, so the
 * headline keeps only what happened ("Restarted 5,854 times"), with grouped digits.
 */
function headline(item: NotesInboxItem): string {
  let text = item.title
  const name = item.resourceName
  if (name && text.startsWith(name) && text.length > name.length + 1) {
    text = text.slice(name.length).trim()
    text = text.charAt(0).toUpperCase() + text.slice(1)
  }
  return text.replace(/\d{4,}/g, (digits) => Number(digits).toLocaleString())
}

/** Compact age for the row's corner: now, 5m, 3h, 2d. The full time is in its tooltip. */
function shortAge(iso: string, t: (key: string, opts?: Record<string, unknown>) => string): string {
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60_000)
  if (!Number.isFinite(minutes) || minutes < 1) return t('notes.inbox.justNow')
  if (minutes < 60) return t('notes.inbox.agoMinutes', { count: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('notes.inbox.agoHours', { count: hours })
  return t('notes.inbox.agoDays', { count: Math.floor(hours / 24) })
}

interface NotesNotificationBellProps {
  className?: string
}

export function NotesNotificationBell({ className }: NotesNotificationBellProps): React.JSX.Element {
  const { t } = useTranslation()
  useSharedClockTick()
  const inbox = useNotesStore((s) => s.inbox)
  const inboxOpen = useNotesStore((s) => s.inboxOpen)
  const setInboxOpen = useNotesStore((s) => s.setInboxOpen)
  const markInboxRead = useNotesStore((s) => s.markInboxRead)
  const markAllInboxRead = useNotesStore((s) => s.markAllInboxRead)
  const markInboxItemsRead = useNotesStore((s) => s.markInboxItemsRead)
  const dismissInbox = useNotesStore((s) => s.dismissInbox)
  const clearInbox = useNotesStore((s) => s.clearInbox)
  const openEdit = useNotesStore((s) => s.openEdit)
  const notes = useNotesStore((s) => s.notes)
  const clusters = useClusterStore((s) => s.clusters)
  const setActiveView = useClusterStore((s) => s.setActiveView)
  const navigateToResource = useClusterStore((s) => s.navigateToResource)
  const unread = inbox.filter((i) => !i.read).length

  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<KindFilter>('all')
  const [clusterFilter, setClusterFilter] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())

  const clusterInfo = useMemo(() => new Map(clusters.map((c) => [c.id, c])), [clusters])

  const counts = useMemo(
    () => ({
      all: inbox.length,
      error: inbox.filter((i) => matchesKind(i, 'error')).length,
      warning: inbox.filter((i) => matchesKind(i, 'warning')).length,
      sparks: inbox.filter((i) => matchesKind(i, 'sparks')).length
    }),
    [inbox]
  )

  const clusterOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const item of inbox) {
      if (isSpark(item) || !item.clusterId || seen.has(item.clusterId)) continue
      seen.set(item.clusterId, clusterInfo.get(item.clusterId)?.customName || item.clusterName || item.clusterId)
    }
    return [...seen].sort((a, b) => a[1].localeCompare(b[1]))
  }, [inbox, clusterInfo])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return inbox.filter((item) => {
      if (!matchesKind(item, kind)) return false
      if (clusterFilter && (isSpark(item) || item.clusterId !== clusterFilter)) return false
      if (!needle) return true
      const haystack = [
        item.title,
        item.body,
        item.resourceName,
        item.namespace,
        item.resourceKind,
        item.clusterName,
        clusterInfo.get(item.clusterId ?? '')?.customName,
        item.alertType ? t(`settings.alerts.types.${item.alertType}`) : ''
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(needle)
    })
  }, [inbox, kind, clusterFilter, query, clusterInfo, t])

  const groups = useMemo<InboxGroup[]>(() => {
    const byKey = new Map<string, InboxGroup>()
    for (const item of visible) {
      // Sparks reminders share one group, even when a reminder is tied to a cluster resource.
      const key = isSpark(item) ? SPARKS_GROUP : (item.clusterId ?? SPARKS_GROUP)
      let group = byKey.get(key)
      if (!group) {
        const cluster = clusterInfo.get(item.clusterId ?? '')
        const name =
          key === SPARKS_GROUP
            ? t('notes.inbox.sparksGroup')
            : cluster?.customName || item.clusterName || item.clusterId || ''
        group = { key, name, status: key === SPARKS_GROUP ? undefined : cluster?.status, items: [], unread: 0 }
        byKey.set(key, group)
      }
      group.items.push(item)
      if (!item.read) group.unread += 1
    }
    // Groups with news first, then by name; Sparks reminders last.
    return [...byKey.values()].sort((a, b) => {
      if (a.key === SPARKS_GROUP) return 1
      if (b.key === SPARKS_GROUP) return -1
      if (a.unread > 0 !== b.unread > 0) return a.unread > 0 ? -1 : 1
      return a.name.localeCompare(b.name)
    })
  }, [visible, clusterInfo, t])

  function openItem(item: NotesInboxItem): void {
    markInboxRead(item.id)
    if (item.source === 'cluster' && item.clusterId && item.resourceName && item.resourceKind && KIND_SET.has(item.resourceKind)) {
      navigateToResource(item.clusterId, {
        kind: item.resourceKind as ResourceKind,
        namespace: item.namespace ?? '',
        name: item.resourceName
      })
      setInboxOpen(false)
      return
    }
    const note = notes.find((n) => n.id === item.noteId)
    if (note && !note.id.startsWith('test-')) {
      openEdit(note)
    } else if (item.source !== 'cluster') {
      setActiveView('notes')
    }
    setInboxOpen(false)
  }

  function toggleGroup(key: string): void {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function resetFilters(): void {
    setQuery('')
    setKind('all')
    setClusterFilter('')
  }

  // Sparks only shows up as a filter when there are reminders (or it is the one selected).
  const kindOptions = (
    [
      { key: 'all', label: t('notes.inbox.filterAll') },
      { key: 'error', label: t('notes.inbox.filterErrors') },
      { key: 'warning', label: t('notes.inbox.filterWarnings') },
      { key: 'sparks', label: t('notes.inbox.filterSparks') }
    ] as Array<{ key: KindFilter; label: string }>
  ).filter((option) => option.key !== 'sparks' || counts.sparks > 0 || kind === 'sparks')
  const filtering = query.trim() !== '' || kind !== 'all' || clusterFilter !== ''

  function renderRow(item: NotesInboxItem): React.JSX.Element {
    const spark = isSpark(item)
    const severity = spark ? 'spark' : (item.severity ?? 'warning')
    const severityLabel = spark
      ? t('notes.inbox.filterSparks')
      : severity === 'error'
        ? t('settings.alerts.severityError')
        : t('settings.alerts.severityWarning')
    const title = headline(item)
    const showName = !spark && !!item.resourceName && title !== item.title
    const typeLabel = item.alertType ? t(`settings.alerts.types.${item.alertType}`) : item.resourceKind
    return (
      <li
        key={item.id}
        className={`ml-notes-inbox__item ml-notes-inbox__item--${severity}${!item.read ? ' is-unread' : ''}`}
      >
        <button type="button" className="ml-notes-inbox__item-main" onClick={() => openItem(item)}>
          <span className="ml-notes-inbox__sev" role="img" aria-label={severityLabel} title={severityLabel}>
            <Icon icon={spark ? BellRing : severity === 'error' ? CircleAlert : TriangleAlert} variant="micro" />
          </span>
          <span className="ml-notes-inbox__item-text">
            <span className="ml-notes-inbox__item-title" title={item.title}>
              {title}
            </span>
            {showName ? (
              <span className="ml-notes-inbox__item-name" title={item.resourceName}>
                {item.resourceName}
              </span>
            ) : null}
            {spark ? (
              item.body ? (
                <span className="ml-notes-inbox__item-detail" title={item.body}>
                  {item.body}
                </span>
              ) : null
            ) : (
              <span className="ml-notes-inbox__item-meta">
                {typeLabel ? <span className="ml-notes-inbox__tag">{typeLabel}</span> : null}
                {item.namespace ? (
                  <span className="ml-notes-inbox__ns" title={item.namespace}>
                    {item.namespace}
                  </span>
                ) : null}
                {item.body ? (
                  <span className="ml-notes-inbox__state" title={item.body}>
                    {item.body}
                  </span>
                ) : null}
              </span>
            )}
          </span>
        </button>
        <span className="ml-notes-inbox__item-side">
          <time className="ml-notes-inbox__time" dateTime={item.firedAt} title={dayjs(item.firedAt).format('MMM D, HH:mm:ss')}>
            {shortAge(item.firedAt, t)}
          </time>
          <Tooltip title={t('notes.inbox.dismiss')}>
            <button
              type="button"
              className="ml-notes-inbox__mini ml-notes-inbox__dismiss"
              aria-label={t('notes.inbox.dismiss')}
              onClick={() => dismissInbox([item.id])}
            >
              <Icon icon={X} variant="micro" />
            </button>
          </Tooltip>
        </span>
      </li>
    )
  }

  const content = (
    <div className="ml-notes-inbox">
      <div className="ml-notes-inbox__header">
        <span className="ml-notes-inbox__title">
          {t('notes.inbox.title')}
          {unread > 0 ? <span className="ml-notes-inbox__new">{t('notes.inbox.unreadCount', { count: unread })}</span> : null}
        </span>
        <div className="ml-notes-inbox__header-actions">
          <Tooltip title={t('notes.inbox.markAllRead')}>
            <button
              type="button"
              className="ml-notes-inbox__mini"
              aria-label={t('notes.inbox.markAllRead')}
              onClick={() => markAllInboxRead()}
              disabled={unread === 0}
            >
              <Icon icon={CheckCheck} variant="micro" />
            </button>
          </Tooltip>
          <Tooltip title={t('notes.inbox.clear')}>
            <button
              type="button"
              className="ml-notes-inbox__mini ml-notes-inbox__mini--danger"
              aria-label={t('notes.inbox.clear')}
              onClick={() => clearInbox()}
              disabled={inbox.length === 0}
            >
              <Icon icon={Trash2} variant="micro" />
            </button>
          </Tooltip>
        </div>
      </div>

      {inbox.length > 0 ? (
        <div className="ml-notes-inbox__filters">
          <div className="ml-notes-inbox__search-row">
            <Input
              className="ml-search-field ml-notes-inbox__search"
              prefix={<Icon icon={Search} variant="micro" className="ml-search-field__icon" />}
              placeholder={t('notes.inbox.search')}
              aria-label={t('notes.inbox.search')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              allowClear
            />
            {clusterOptions.length > 1 ? (
              <Select
                className="ml-notes-inbox__cluster"
                value={clusterFilter}
                onChange={setClusterFilter}
                popupMatchSelectWidth={false}
                aria-label={t('notes.inbox.allClusters')}
                options={[
                  { value: '', label: t('notes.inbox.allClusters') },
                  ...clusterOptions.map(([id, name]) => ({ value: id, label: name }))
                ]}
              />
            ) : null}
          </div>
          <div className="ml-notes-inbox__segments" role="group" aria-label={t('notes.inbox.title')}>
            {kindOptions.map((option) => (
              <button
                key={option.key}
                type="button"
                aria-pressed={kind === option.key}
                className={`ml-notes-inbox__segment ml-notes-inbox__segment--${option.key}${kind === option.key ? ' is-active' : ''}`}
                onClick={() => setKind(option.key)}
              >
                {option.key === 'error' || option.key === 'warning' ? (
                  <span className="ml-notes-inbox__segment-dot" aria-hidden />
                ) : null}
                {option.label}
                <span className="ml-notes-inbox__segment-count">{counts[option.key]}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {inbox.length === 0 ? (
        <div className="ml-notes-inbox__empty">
          <span className="ml-notes-inbox__empty-icon" aria-hidden>
            <Icon icon={BellOff} variant="detail" />
          </span>
          <span>{t('notes.inbox.empty')}</span>
        </div>
      ) : groups.length === 0 ? (
        <div className="ml-notes-inbox__empty">
          <span className="ml-notes-inbox__empty-icon" aria-hidden>
            <Icon icon={SearchX} variant="detail" />
          </span>
          <span>{t('notes.inbox.noMatch')}</span>
          <Button size="small" type="link" onClick={resetFilters}>
            {t('notes.inbox.resetFilters')}
          </Button>
        </div>
      ) : (
        <div className="ml-notes-inbox__body">
          {groups.map((group) => {
            const open = !collapsed.has(group.key)
            const ids = group.items.map((i) => i.id)
            return (
              <section key={group.key} className="ml-notes-inbox__group">
                <div className="ml-notes-inbox__group-head">
                  <button
                    type="button"
                    className="ml-notes-inbox__group-toggle"
                    aria-expanded={open}
                    aria-label={open ? t('notes.inbox.collapseGroup', { name: group.name }) : t('notes.inbox.expandGroup', { name: group.name })}
                    onClick={() => toggleGroup(group.key)}
                  >
                    <Icon icon={ChevronDown} variant="micro" className={`ml-notes-inbox__chevron${open ? '' : ' is-closed'}`} />
                    {group.key === SPARKS_GROUP ? (
                      <Icon icon={Sparkles} variant="micro" className="ml-notes-inbox__group-glyph" />
                    ) : (
                      <span className={`ml-notes-inbox__dot ml-notes-inbox__dot--${group.status ?? 'idle'}`} aria-hidden />
                    )}
                    <span className="ml-notes-inbox__group-name" title={group.name}>
                      {group.name}
                    </span>
                    <span className="ml-notes-inbox__group-count">{group.items.length}</span>
                    {group.unread > 0 ? (
                      <span className="ml-notes-inbox__group-new">{t('notes.inbox.unreadCount', { count: group.unread })}</span>
                    ) : null}
                  </button>
                  <div className="ml-notes-inbox__group-actions">
                    {group.unread > 0 ? (
                      <Tooltip title={t('notes.inbox.markGroupRead', { name: group.name })}>
                        <button
                          type="button"
                          className="ml-notes-inbox__mini"
                          aria-label={t('notes.inbox.markGroupRead', { name: group.name })}
                          onClick={() => markInboxItemsRead(ids)}
                        >
                          <Icon icon={CheckCheck} variant="micro" />
                        </button>
                      </Tooltip>
                    ) : null}
                    <Tooltip title={t('notes.inbox.clearGroup', { name: group.name })}>
                      <button
                        type="button"
                        className="ml-notes-inbox__mini"
                        aria-label={t('notes.inbox.clearGroup', { name: group.name })}
                        onClick={() => dismissInbox(ids)}
                      >
                        <Icon icon={X} variant="micro" />
                      </button>
                    </Tooltip>
                  </div>
                </div>
                {open ? <ul className="ml-notes-inbox__list">{group.items.map(renderRow)}</ul> : null}
              </section>
            )
          })}
        </div>
      )}

      <div className="ml-notes-inbox__footer">
        <span className="ml-notes-inbox__shown">
          {filtering && inbox.length > 0 ? t('notes.inbox.shown', { shown: visible.length, total: inbox.length }) : null}
        </span>
        <Button
          type="link"
          size="small"
          icon={<Icon icon={Sparkles} variant="micro" />}
          onClick={() => {
            setActiveView('notes')
            setInboxOpen(false)
          }}
        >
          {t('notes.inbox.openNotes')}
        </Button>
      </div>
    </div>
  )

  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      arrow={false}
      open={inboxOpen}
      rootClassName="ml-notes-inbox-popover"
      onOpenChange={(open) => {
        setInboxOpen(open)
        // Read on close, not on open: the new ones stay marked while the panel is up.
        if (!open) markAllInboxRead()
      }}
      content={content}
    >
      <button
        type="button"
        className={`ml-icon-btn ml-action-btn ml-notes-bell-btn${unread > 0 ? ' has-unread' : ''}${className ? ` ${className}` : ''}`}
        aria-label={unread > 0 ? t('notes.inbox.titleUnread', { count: unread }) : t('notes.inbox.title')}
        title={unread > 0 ? t('notes.inbox.titleUnread', { count: unread }) : t('notes.inbox.title')}
      >
        <Icon icon={unread > 0 ? BellRing : Bell} variant="toolbar" />
        {unread > 0 ? (
          <span key={unread} className="ml-notes-bell-badge" aria-hidden>
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
    </Popover>
  )
}
