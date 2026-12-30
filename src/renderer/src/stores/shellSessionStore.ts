import { create } from 'zustand'
import type { ShellSessionRecord } from '@shared/types/shellSession'
import { useBottomPanelStore } from './bottomPanelStore'

interface ShellSessionStore {
  /** Running and past shell sessions, newest first, as the main process records them. */
  sessions: ShellSessionRecord[]
  drawerOpen: boolean
  /** The session whose output the drawer shows; null shows the list. */
  logSessionId: string | null
  setSessions: (sessions: ShellSessionRecord[]) => void
  openDrawer: () => void
  closeDrawer: () => void
  viewLog: (sessionId: string | null) => void
}

export const useShellSessionStore = create<ShellSessionStore>((set) => ({
  sessions: [],
  drawerOpen: false,
  logSessionId: null,
  setSessions: (sessions) => set({ sessions }),
  openDrawer: () => set({ drawerOpen: true }),
  closeDrawer: () => set({ drawerOpen: false, logSessionId: null }),
  viewLog: (logSessionId) => set({ logSessionId })
}))

let started = false

/**
 * Follow the main process's session list. Terminals that are still running when the page loads
 * (the window was reloaded) get their tabs back, so they can be reached again.
 */
export function startShellSessionSync(): void {
  if (started || typeof window === 'undefined' || !window.api?.shellSessions) return
  started = true
  const { setSessions } = useShellSessionStore.getState()
  window.api.shellSessions.onChanged((payload) => setSessions(payload.sessions))
  void window.api.shellSessions
    .list()
    .then(({ sessions }) => {
      setSessions(sessions)
      const { adoptTerminal } = useBottomPanelStore.getState()
      // Oldest first, so the tabs come back in the order they were opened.
      for (const session of [...sessions].reverse()) {
        if (session.kind === 'terminal' && session.status === 'running' && session.clusterId) {
          adoptTerminal(session.clusterId, session.id, session.title)
        }
      }
    })
    .catch(() => undefined)
}
