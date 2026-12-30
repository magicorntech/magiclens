import { memo, useDeferredValue, useLayoutEffect, useRef } from 'react'
import { Empty } from 'antd'
import { Layers } from 'lucide-react'
import logo from '../../assets/logo.svg'
import { useClusterStore } from '../../stores/clusterStore'
import { useAiAgentStore } from '../../stores/aiAgentStore'
import { canUseSplitLayouts, useLayoutMode } from '../../hooks/useLayoutMode'
import { ClusterView } from '../../pages/ClusterView'
import { Icon } from '../ui/Icon'
import { playEnter } from '../ui/motion/enterAnimation'
import { AiAssistantPanel } from '../Layout/AiAssistantPanel'
import { ClusterSplitPanes } from './ClusterSplitPanes'

/** Memoized: while the next cluster is being prepared, the one on screen is not rendered again. */
const ShownClusterView = memo(ClusterView)

export function ClusterTabBar(): React.JSX.Element {
  const activeClusterId = useClusterStore((s) => s.activeClusterId)
  const splitView = useClusterStore((s) => s.splitView)
  const splitLeftClusterId = useClusterStore((s) => s.splitLeftClusterId)
  const splitRightClusterId = useClusterStore((s) => s.splitRightClusterId)
  const focusedSplitPane = useClusterStore((s) => s.focusedSplitPane)
  const clusters = useClusterStore((s) => s.clusters)
  const hideAssistant = useAiAgentStore((s) => s.hideAssistant)
  const assistantOpen = useAiAgentStore((s) => s.panelOpen)
  const layoutMode = useLayoutMode()
  const allowClusterSplit = canUseSplitLayouts(layoutMode)
  const splitActive = Boolean(
    splitView &&
      allowClusterSplit &&
      splitLeftClusterId &&
      splitRightClusterId &&
      splitLeftClusterId !== splitRightClusterId
  )
  const focusedClusterId = focusedSplitPane === 'right' ? splitRightClusterId : splitLeftClusterId
  const focusedCluster = clusters.find((cluster) => cluster.id === focusedClusterId) ?? null
  const showSplitAssistant = splitActive && !hideAssistant && assistantOpen && focusedCluster != null
  // A cluster's view is heavy to build. The tab strip answers the click at once; the view follows
  // as soon as it is ready, and the one on screen stays as it is until then.
  const openedTabs = useClusterStore((s) => s.openedTabs)
  const deferredClusterId = useDeferredValue(activeClusterId)
  const shownClusterId =
    deferredClusterId && openedTabs.includes(deferredClusterId) ? deferredClusterId : activeClusterId
  const switching = !splitActive && shownClusterId !== activeClusterId

  // The new cluster lands in place and fades in: opacity only, so the compositor carries it while
  // the page is still filling in. A page sliding in from the side dropped frames for that reason.
  const bodyRef = useRef<HTMLDivElement>(null)
  const shownKey = splitActive ? 'split' : shownClusterId
  useLayoutEffect(() => {
    playEnter(bodyRef.current, 0, 150)
  }, [shownKey])

  return (
    <div className="ml-cluster-workspace">
      <div
        ref={bodyRef}
        className={`ml-cluster-workspace-body${showSplitAssistant ? ' ml-cluster-workspace-body--assistant' : ''}`}
        aria-busy={switching || undefined}
      >
        {splitActive && splitLeftClusterId && splitRightClusterId ? (
          <>
            <ClusterSplitPanes
              leftClusterId={splitLeftClusterId}
              rightClusterId={splitRightClusterId}
              focusedPane={focusedSplitPane}
            />
            {showSplitAssistant && focusedCluster ? (
              <AiAssistantPanel
                clusterId={focusedCluster.id}
                clusterName={focusedCluster.customName || focusedCluster.contextName || focusedCluster.id}
                namespace={focusedCluster.selectedNamespace}
                selectedKind={focusedCluster.selectedResourceKind}
                selectedVirtualPage={focusedCluster.selectedVirtualPage}
              />
            ) : null}
          </>
        ) : shownClusterId ? (
          <ShownClusterView clusterId={shownClusterId} />
        ) : (
          <div className="ml-cluster-empty">
            <img src={logo} alt="" className="ml-cluster-empty__logo" width={64} height={64} />
            <div className="ml-cluster-empty__icon">
              <Icon icon={Layers} variant="action" />
            </div>
            <h3 className="ml-cluster-empty__title">Open a cluster tab to get started</h3>
            <p className="ml-cluster-empty__desc">
              Pick a favorite or workspace cluster from the sidebar, or open one from the Clusters page.
            </p>
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={false} />
          </div>
        )}
      </div>
    </div>
  )
}
