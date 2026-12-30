import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Drawer, Input, Popconfirm, Segmented, Tooltip } from 'antd'
import { ArrowLeft, ArrowUpRight, Box, RefreshCw, ScrollText, Search, Server, Square, Terminal as TerminalIcon, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import type { ShellSessionKind, ShellSessionRecord } from '@shared/types/shellSession'
import { useBottomPanelStore } from '../../stores/bottomPanelStore'
import { useClusterStore } from '../../stores/clusterStore'
import { useShellSessionStore } from '../../stores/shellSessionStore'
import { useAppPalette } from '../../stores/useAppPalette'
import { Icon } from '../ui/Icon'
import { StatusBadge } from '../ui/StatusBadge'
import {
  countRunning,
  describeEndReason,
  filterSessions,
  formatDuration,
  sessionDuration,
  sessionTarget,
  type SessionFilter
} from './sessionsModel'

const KIND_ICON: Record<ShellSessionKind, LucideIcon> = {
  terminal: TerminalIcon,
  'pod-exec': Box,
  'node-exec': Server
}
const KIND_LABEL: Record<ShellSessionKind, string> = {
  terminal: 'sessions.kind.terminal',
  'pod-exec': 'sessions.kind.podExec',
  'node-exec': 'sessions.kind.nodeExec'
}

/** Running and past terminals and shells of every cluster, with what each one printed. */
export function SessionsDrawer(): React.JSX.Element {
  const { t } = useTranslation()
  const open = useShellSessionStore((s) => s.drawerOpen)
  const close = useShellSessionStore((s) => s.closeDrawer)
  const sessions = useShellSessionStore((s) => s.sessions)
  const logSessionId = useShellSessionStore((s) => s.logSessionId)
  const viewLog = useShellSessionStore((s) => s.viewLog)
  const logSession = logSessionId ? sessions.find((session) => session.id === logSessionId) : undefined

  return (
    <Drawer
      open={open}
      onClose={close}
      width={560}
      destroyOnHidden
      className="ml-sessions-drawer"
      title={
        logSession ? (
          <span className="ml-sessions-drawer__title">
            <Tooltip title={t('sessions.back')}>
              <button
                type="button"
                className="ml-icon-btn ml-sessions-drawer__back"
                aria-label={t('sessions.back')}
                onClick={() => viewLog(null)}
              >
                <Icon icon={ArrowLeft} variant="action" />
              </button>
            </Tooltip>
            <span className="ml-sessions-drawer__title-text">{logSession.title}</span>
          </span>
        ) : (
          t('sessions.title')
        )
      }
    >
      {logSession ? <SessionLog session={logSession} /> : <SessionList sessions={sessions} />}
    </Drawer>
  )
}

function SessionList({ sessions }: { sessions: ShellSessionRecord[] }): React.JSX.Element {
  const { t } = useTranslation()
  const activeClusterId = useClusterStore((s) => (s.activeView === 'tabs' ? s.activeClusterId : null))
  const [filter, setFilter] = useState<SessionFilter>('all')
  const [onlyCluster, setOnlyCluster] = useState(false)
  const [search, setSearch] = useState('')
  const now = useNow(sessions.some((session) => session.status === 'running'))

  const clusterId = onlyCluster ? activeClusterId : null
  const scoped = useMemo(() => filterSessions(sessions, { filter: 'all', clusterId, search: '' }), [sessions, clusterId])
  const rows = useMemo(() => filterSessions(scoped, { filter, clusterId: null, search }), [scoped, filter, search])
  const running = countRunning(scoped)
  const ended = scoped.length - running

  return (
    <div className="ml-sessions">
      <div className="ml-sessions__bar">
        <Input
          size="small"
          allowClear
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('sessions.search')}
          aria-label={t('sessions.search')}
          prefix={<Icon icon={Search} variant="detail" />}
        />
        <Popconfirm
          title={t('sessions.clearEndedConfirm')}
          okText={t('sessions.clearEnded')}
          okButtonProps={{ danger: true }}
          disabled={ended === 0}
          onConfirm={() => void window.api.shellSessions.clearEnded()}
        >
          <Button size="small" disabled={ended === 0}>
            {t('sessions.clearEnded')}
          </Button>
        </Popconfirm>
      </div>
      <div className="ml-sessions__bar">
        <Segmented<SessionFilter>
          size="small"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `${t('sessions.filterAll')} ${scoped.length}` },
            { value: 'running', label: `${t('sessions.filterRunning')} ${running}` },
            { value: 'ended', label: `${t('sessions.filterEnded')} ${ended}` }
          ]}
        />
        {activeClusterId ? (
          <Segmented<boolean>
            size="small"
            value={onlyCluster}
            onChange={setOnlyCluster}
            options={[
              { value: false, label: t('sessions.scopeAll') },
              { value: true, label: t('sessions.scopeCluster') }
            ]}
          />
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="ml-sessions__empty">{sessions.length === 0 ? t('sessions.empty') : t('sessions.emptyFiltered')}</p>
      ) : (
        <ul className="ml-sessions__list">
          {rows.map((session) => (
            <SessionRow key={session.id} session={session} now={now} />
          ))}
        </ul>
      )}
    </div>
  )
}

function SessionRow({ session, now }: { session: ShellSessionRecord; now: number }): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const viewLog = useShellSessionStore((s) => s.viewLog)
  const close = useShellSessionStore((s) => s.closeDrawer)
  const clusterKnown = useClusterStore((s) => s.clusters.some((cluster) => cluster.id === session.clusterId))
  const isRunning = session.status === 'running'
  const duration = sessionDuration(session, now)
  const target = sessionTarget(session)
  const started = new Date(session.startedAt).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
  // A node shell lives only while its tab is open, so there is nothing to go back to.
  const canOpen = isRunning && clusterKnown && session.kind !== 'node-exec'

  function openSession(): void {
    const clusters = useClusterStore.getState()
    if (session.kind === 'terminal') {
      clusters.openClusterTab(session.clusterId)
      const panel = useBottomPanelStore.getState()
      panel.adoptTerminal(session.clusterId, session.id, session.title)
      panel.setActiveTab(session.clusterId, session.id)
    } else if (session.namespace && session.podName) {
      clusters.navigateToResource(session.clusterId, {
        kind: 'Pods',
        namespace: session.namespace,
        name: session.podName
      })
    }
    close()
  }

  return (
    <li className="ml-session-row" data-status={session.status}>
      <span className="ml-session-row__icon" aria-hidden>
        <Icon icon={KIND_ICON[session.kind]} variant="action" />
      </span>
      <div className="ml-session-row__main">
        <div className="ml-session-row__head">
          <span className="ml-session-row__title">{session.title}</span>
          <StatusBadge
            label={isRunning ? t('sessions.status.running') : t('sessions.status.ended')}
            variant={isRunning ? 'running' : 'default'}
          />
        </div>
        <div className="ml-session-row__meta">
          {[t(KIND_LABEL[session.kind]), session.clusterName, target].filter(Boolean).join(' · ')}
        </div>
        <div className="ml-session-row__meta">
          {[started, duration === null ? null : formatDuration(duration), isRunning ? null : describeEndReason(session.endReason, t)]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>
      <div className="ml-session-row__actions">
        {canOpen ? (
          <RowAction label={t('sessions.open')} icon={ArrowUpRight} onClick={openSession} />
        ) : null}
        <RowAction label={t('sessions.viewOutput')} icon={ScrollText} onClick={() => viewLog(session.id)} />
        {isRunning ? (
          <RowAction
            label={t('sessions.end')}
            icon={Square}
            onClick={() => void window.api.shellSessions.end({ sessionId: session.id })}
          />
        ) : (
          <RowAction
            label={t('sessions.delete')}
            icon={Trash2}
            onClick={() => void window.api.shellSessions.remove({ sessionId: session.id })}
          />
        )}
      </div>
    </li>
  )
}

function RowAction({ label, icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }): React.JSX.Element {
  return (
    <Tooltip title={label}>
      <button type="button" className="ml-icon-btn ml-session-row__action" aria-label={label} onClick={onClick}>
        <Icon icon={icon} variant="action" />
      </button>
    </Tooltip>
  )
}

/** What a session printed, read-only. A running session's output is a snapshot until refreshed. */
function SessionLog({ session }: { session: ShellSessionRecord }): React.JSX.Element {
  const { t } = useTranslation()
  const palette = useAppPalette()
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(session.truncated)
  const [refreshToken, setRefreshToken] = useState(0)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const term = new Terminal({
      convertEol: true,
      disableStdin: true,
      cursorBlink: false,
      fontSize: 13,
      scrollback: 20_000,
      fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
      theme: { background: palette.terminalBg, foreground: palette.terminalFg, cursor: palette.terminalBg }
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(host)
    const refit = (): void => {
      try {
        fit.fit()
      } catch {
        // The drawer is still sliding in.
      }
    }
    refit()
    const observer = new ResizeObserver(refit)
    observer.observe(host)
    let cancelled = false
    setError(null)
    void window.api.shellSessions.log({ sessionId: session.id }).then((res) => {
      if (cancelled) return
      if (!res.ok) {
        setError(t('sessions.noOutput'))
        return
      }
      setTruncated(res.record.truncated)
      if (!res.output) setError(t('sessions.noOutput'))
      else term.write(res.output)
    })
    return () => {
      cancelled = true
      observer.disconnect()
      term.dispose()
    }
  }, [session.id, refreshToken, palette.terminalBg, palette.terminalFg, t])

  return (
    <div className="ml-sessions-log">
      <div className="ml-sessions-log__bar">
        <span className="ml-session-row__meta">
          {[session.clusterName, sessionTarget(session)].filter(Boolean).join(' · ')}
        </span>
        <StatusBadge
          label={session.status === 'running' ? t('sessions.status.running') : t('sessions.status.ended')}
          variant={session.status === 'running' ? 'running' : 'default'}
        />
        {session.status === 'running' ? (
          <Button
            size="small"
            icon={<Icon icon={RefreshCw} variant="detail" />}
            onClick={() => setRefreshToken((token) => token + 1)}
          >
            {t('sessions.refresh')}
          </Button>
        ) : null}
      </div>
      {truncated ? <p className="ml-sessions-log__note">{t('sessions.truncated')}</p> : null}
      {error ? <p className="ml-sessions-log__note">{error}</p> : null}
      <div ref={hostRef} className="ml-sessions-log__term" hidden={error !== null} />
    </div>
  )
}

/** A clock for running durations; it only ticks while something is running. */
function useNow(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!ticking) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [ticking])
  return now
}
