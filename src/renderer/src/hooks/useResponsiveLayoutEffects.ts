import { useEffect } from 'react'
import { useClusterStore } from '../stores/clusterStore'
import { canUseSplitLayouts, useLayoutMode } from './useLayoutMode'

export function useResponsiveLayoutEffects(): void {
  const mode = useLayoutMode()
  const splitAllowed = canUseSplitLayouts(mode)
  const splitView = useClusterStore((s) => s.splitView)
  const setSplitAllowed = useClusterStore((s) => s.setSplitAllowed)
  const setLeftSidebarCollapsed = useClusterStore((s) => s.setLeftSidebarCollapsed)

  // The store pauses split while the window is too narrow and brings the same panes back after.
  // `splitView` is a dependency so a split restored into a narrow window is paused as well.
  useEffect(() => {
    setSplitAllowed(splitAllowed)
  }, [splitAllowed, splitView, setSplitAllowed])

  useEffect(() => {
    if (mode === 'mobile') {
      setLeftSidebarCollapsed(true)
    }
  }, [mode, setLeftSidebarCollapsed])
}
