import { useMemo, useState } from 'react'
import { Button } from 'antd'
import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import { ShellStatusBadge } from '../Sessions/ShellStatusBadge'
import { newShellSessionId, type ShellTerminalSpec } from '../Terminal/shellTerminals'
import { useShellTerminal } from '../Terminal/useShellTerminal'

interface NodeExecPanelProps {
  clusterId: string
  nodeName: string
  isActive: boolean
}

/**
 * A host shell on a node. It runs in a privileged debug pod, so unlike a pod shell it is not left
 * running: it ends, and its pod is removed, when this tab is left. Its output stays in the record.
 */
export function NodeExecPanel({ clusterId, nodeName, isActive }: NodeExecPanelProps): React.JSX.Element {
  const { t } = useTranslation()
  const [restartToken, setRestartToken] = useState(0)

  const spec = useMemo<ShellTerminalSpec | null>(() => {
    if (!isActive) return null
    const sessionId = newShellSessionId(`node-${restartToken}`)
    return {
      sessionId,
      kind: 'node-exec',
      start: async (cols, rows) => {
        await window.api.node.exec.start({ sessionId, clusterId, nodeName, cols, rows })
        return null
      }
    }
  }, [isActive, clusterId, nodeName, restartToken])
  const { containerRef, status } = useShellTerminal({ spec, isActive, keepAlive: false })

  return (
    <div className="ml-pod-exec">
      <div className="ml-pod-exec__toolbar ml-shell-toolbar">
        <ShellStatusBadge status={status} />
        <Button
          size="small"
          icon={<Icon icon={RefreshCw} variant="detail" />}
          onClick={() => setRestartToken((token) => token + 1)}
        >
          {t('sessions.restart')}
        </Button>
        <span className="ml-shell-toolbar__hint">{t('sessions.nodeHint')}</span>
      </div>
      <div ref={containerRef} className="ml-pod-exec__term" />
    </div>
  )
}
