import { Button, Empty, List, Popover, Typography } from 'antd'
import dayjs from 'dayjs'
import { Bell, BellRing } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ResourceKind } from '@shared/resourceKinds'
import { RESOURCE_KINDS } from '@shared/resourceKinds'
import { Icon } from '../ui/Icon'
import { useNotesStore } from '../../stores/notesStore'
import { useClusterStore } from '../../stores/clusterStore'

const KIND_SET = new Set<string>(RESOURCE_KINDS)

interface NotesNotificationBellProps {
  className?: string
}

export function NotesNotificationBell({ className }: NotesNotificationBellProps): React.JSX.Element {
  const { t } = useTranslation()
  const inbox = useNotesStore((s) => s.inbox)
  const inboxOpen = useNotesStore((s) => s.inboxOpen)
  const setInboxOpen = useNotesStore((s) => s.setInboxOpen)
  const markInboxRead = useNotesStore((s) => s.markInboxRead)
  const markAllInboxRead = useNotesStore((s) => s.markAllInboxRead)
  const clearInbox = useNotesStore((s) => s.clearInbox)
  const openEdit = useNotesStore((s) => s.openEdit)
  const notes = useNotesStore((s) => s.notes)
  const setActiveView = useClusterStore((s) => s.setActiveView)
  const navigateToResource = useClusterStore((s) => s.navigateToResource)
  const unread = inbox.filter((i) => !i.read).length

  const content = (
    <div className="ml-notes-inbox">
      <div className="ml-notes-inbox__header">
        <Typography.Text strong>{t('notes.inbox.title')}</Typography.Text>
        <div className="ml-notes-inbox__header-actions">
          <Button type="link" size="small" onClick={() => markAllInboxRead()} disabled={unread === 0}>
            {t('notes.inbox.markAllRead')}
          </Button>
          <Button type="link" size="small" onClick={() => clearInbox()} disabled={inbox.length === 0}>
            {t('notes.inbox.clear')}
          </Button>
        </div>
      </div>

      {inbox.length === 0 ? (
        <div className="ml-notes-inbox__body ml-notes-inbox__body--empty">
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('notes.inbox.empty')} />
        </div>
      ) : (
        <List
          className="ml-notes-inbox__body"
          size="small"
          dataSource={inbox}
          renderItem={(item) => (
            <List.Item
              className={`ml-notes-inbox__item${!item.read ? ' ml-notes-inbox__item--unread' : ''}`}
              onClick={() => {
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
              }}
            >
              <List.Item.Meta
                avatar={<Icon icon={BellRing} variant="detail" />}
                title={item.title}
                description={
                  <div>
                    {item.body ? (
                      <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ marginBottom: 2, fontSize: 12 }}>
                        {item.body}
                      </Typography.Paragraph>
                    ) : null}
                    <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                      {dayjs(item.firedAt).format('MMM D, HH:mm:ss')}
                    </Typography.Text>
                  </div>
                }
              />
            </List.Item>
          )}
        />
      )}

      <div className="ml-notes-inbox__footer">
        <Button
          type="link"
          size="small"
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
      open={inboxOpen}
      onOpenChange={(open) => {
        setInboxOpen(open)
        if (open) markAllInboxRead()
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
