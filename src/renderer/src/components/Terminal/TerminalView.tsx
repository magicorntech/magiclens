import { useMemo } from 'react'
import type { ShellTerminalSpec } from './shellTerminals'
import { useShellTerminal } from './useShellTerminal'

interface TerminalViewProps {
  sessionId: string
  clusterId: string
  title: string
  isActive: boolean
}

/**
 * A local shell scoped to one cluster's kubeconfig. The shell belongs to the tab, not to this view:
 * it keeps running while another cluster is shown and ends when its tab is closed.
 */
export function TerminalView({ sessionId, clusterId, title, isActive }: TerminalViewProps): React.JSX.Element {
  const spec = useMemo<ShellTerminalSpec>(
    () => ({
      sessionId,
      kind: 'terminal',
      start: async (cols, rows) => {
        const res = await window.api.terminal.start({ sessionId, cols, rows, clusterId, title })
        if (!res.ok) throw new Error(res.error)
        return res
      }
    }),
    [sessionId, clusterId, title]
  )
  const { containerRef } = useShellTerminal({ spec, isActive })
  return <div ref={containerRef} className="ml-terminal-view" />
}
