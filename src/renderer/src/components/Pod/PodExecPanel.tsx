import { useEffect, useMemo, useState } from 'react'
import { Button, Select } from 'antd'
import { History, RefreshCw, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isPodDetailData } from '@shared/types/pod'
import { usePodDetail } from '../../queries/usePodDetail'
import { useShellSessionStore } from '../../stores/shellSessionStore'
import { Icon } from '../ui/Icon'
import { LoadingState } from '../ResourceTable/EmptyErrorStates'
import { execSessionFor } from '../Sessions/sessionsModel'
import { ShellStatusBadge } from '../Sessions/ShellStatusBadge'
import { closeShellSession, type ShellTerminalSpec } from '../Terminal/shellTerminals'
import { useShellTerminal } from '../Terminal/useShellTerminal'

interface PodExecPanelProps {
  clusterId: string
  namespace: string
  podName: string
  isActive: boolean
}

/**
 * A shell in one of the pod's containers. It belongs to the container, not to this tab: leaving the
 * tab, the pod or the cluster leaves it running, and coming back joins it. It ends when the user
 * ends it, when it has been idle for a while, or when the cluster disconnects.
 */
export function PodExecPanel({ clusterId, namespace, podName, isActive }: PodExecPanelProps): React.JSX.Element {
  const { t } = useTranslation()
  const { data: detail, isLoading } = usePodDetail(clusterId, namespace, podName, isActive)
  const containers = useMemo(
    () => (isPodDetailData(detail) ? detail.containers.map((c) => c.name) : []),
    [detail]
  )
  const openSessions = useShellSessionStore((s) => s.openDrawer)

  const [containerName, setContainerName] = useState<string | null>(null)
  const [session, setSession] = useState<{ key: string; id: string } | null>(null)

  useEffect(() => {
    if (!containerName && containers.length > 0) setContainerName(containers[0])
  }, [containers, containerName])

  const target = useMemo(
    () => (containerName ? { clusterId, namespace, podName, containerName } : null),
    [clusterId, namespace, podName, containerName]
  )
  const targetKey = target ? [clusterId, namespace, podName, target.containerName].join('/') : null

  useEffect(() => {
    if (!isActive || !target || !targetKey) return
    setSession({ key: targetKey, id: execSessionFor(target, useShellSessionStore.getState().sessions) })
  }, [isActive, target, targetKey])

  const sessionId = session && session.key === targetKey ? session.id : null
  const spec = useMemo<ShellTerminalSpec | null>(() => {
    if (!isActive || !sessionId || !target) return null
    return {
      sessionId,
      kind: 'pod-exec',
      start: (cols, rows) => window.api.pod.exec.start({ sessionId, ...target, cols, rows })
    }
  }, [isActive, sessionId, target])
  const { containerRef, status } = useShellTerminal({ spec, isActive })

  function restart(): void {
    if (!target || !targetKey) return
    if (sessionId) closeShellSession(sessionId, 'pod-exec')
    setSession({ key: targetKey, id: execSessionFor(target, useShellSessionStore.getState().sessions, true) })
  }

  if (isLoading) return <LoadingState />

  return (
    <div className="ml-pod-exec">
      <div className="ml-pod-exec__toolbar ml-shell-toolbar">
        {containers.length > 1 && (
          <Select
            size="small"
            value={containerName}
            onChange={setContainerName}
            options={containers.map((c) => ({ label: c, value: c }))}
            style={{ width: 180 }}
          />
        )}
        <ShellStatusBadge status={status} />
        <Button size="small" icon={<Icon icon={RefreshCw} variant="detail" />} onClick={restart}>
          {t('sessions.restart')}
        </Button>
        {status !== 'ended' && sessionId ? (
          <Button
            size="small"
            icon={<Icon icon={Square} variant="detail" />}
            onClick={() => void window.api.shellSessions.end({ sessionId })}
          >
            {t('sessions.end')}
          </Button>
        ) : null}
        <Button size="small" type="text" icon={<Icon icon={History} variant="detail" />} onClick={openSessions}>
          {t('sessions.title')}
        </Button>
        <span className="ml-shell-toolbar__hint">{t('sessions.execHint')}</span>
      </div>
      <div ref={containerRef} className="ml-pod-exec__term" />
    </div>
  )
}
