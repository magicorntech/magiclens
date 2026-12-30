import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ITheme } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useAppPalette } from '../../stores/useAppPalette'
import {
  acquireShellTerminal,
  disposeShellTerminal,
  releaseShellTerminal,
  type ShellTerminal,
  type ShellTerminalSpec,
  type ShellViewStatus
} from './shellTerminals'

interface UseShellTerminal {
  /** The session to show; null shows nothing (and leaves a running session alone). */
  spec: ShellTerminalSpec | null
  isActive: boolean
  /** False ends the session when its view goes away. */
  keepAlive?: boolean
}

const noop = (): (() => void) => () => undefined

/**
 * Show a shell session in a container. The session and its terminal live outside the component, so
 * unmounting (another cluster, another tab, a moved panel, a theme change) loses nothing.
 */
export function useShellTerminal({ spec, isActive, keepAlive = true }: UseShellTerminal): {
  containerRef: React.RefObject<HTMLDivElement | null>
  status: ShellViewStatus
} {
  const palette = useAppPalette()
  const theme = useMemo<ITheme>(
    () => ({ background: palette.terminalBg, foreground: palette.terminalFg, cursor: palette.primary }),
    [palette.terminalBg, palette.terminalFg, palette.primary]
  )
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [terminal, setTerminal] = useState<ShellTerminal | null>(null)
  const latest = useRef({ spec, theme })
  latest.current = { spec, theme }
  const sessionId = spec?.sessionId ?? null

  useEffect(() => {
    const host = containerRef.current
    const current = latest.current.spec
    if (!host || !current) return
    const shell = acquireShellTerminal(current, latest.current.theme)
    shell.mount(host)
    setTerminal(shell)

    const resizeObserver = new ResizeObserver(() => shell.fit())
    resizeObserver.observe(host)
    const onMouseDown = (): void => shell.focus()
    host.addEventListener('mousedown', onMouseDown)

    return () => {
      host.removeEventListener('mousedown', onMouseDown)
      resizeObserver.disconnect()
      shell.unmount()
      setTerminal(null)
      if (!keepAlive) releaseShellTerminal(shell)
      // An ended session has nothing left to keep on the page; its output stays in the record.
      else if (shell.status === 'ended') disposeShellTerminal(current.sessionId)
    }
  }, [sessionId, keepAlive])

  useEffect(() => {
    if (terminal) terminal.term.options.theme = theme
  }, [terminal, theme])

  useEffect(() => {
    if (!isActive || !terminal) return
    // Refit after the tab or drawer layout has settled.
    const frame = requestAnimationFrame(() => {
      terminal.fit()
      terminal.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [isActive, terminal])

  const status = useSyncExternalStore(
    terminal ? terminal.subscribe : noop,
    () => terminal?.status ?? 'connecting'
  )
  return { containerRef, status }
}
