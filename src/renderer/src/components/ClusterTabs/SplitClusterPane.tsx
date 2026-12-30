import { memo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ClusterView } from '../../pages/ClusterView'
import { useClusterStore } from '../../stores/clusterStore'
import { useEnterAnimation } from '../ui/motion/enterAnimation'

interface SplitClusterPaneProps {
  clusterId: string
  pane: 'left' | 'right'
  focused: boolean
}

/**
 * Split pane body only — cluster tabs stay in the top browser strip (avoids duplicate tabs).
 * Memoized so dragging the divider does not re-render the cluster views on every mouse move.
 */
export const SplitClusterPane = memo(function SplitClusterPane({
  clusterId,
  pane,
  focused
}: SplitClusterPaneProps): React.JSX.Element {
  const { t } = useTranslation()
  const setFocusedSplitPane = useClusterStore((s) => s.setFocusedSplitPane)
  const cluster = useClusterStore((s) => s.clusters.find((c) => c.id === clusterId))
  // A pane that gets another cluster fades it in; the other pane stays as it is.
  const bodyRef = useRef<HTMLDivElement>(null)
  useEnterAnimation(bodyRef, clusterId)

  return (
    // Pressing anywhere in the pane, its label included, brings its cluster in front.
    <div
      className={`ml-split-cluster-column${focused ? ' ml-split-cluster-column--focused' : ''}`}
      onMouseDown={() => setFocusedSplitPane(pane)}
    >
      <div className={`ml-split-cluster-pane-label${focused ? ' is-focused' : ''}`}>
        <span
          className={`ml-split-cluster-pane-label__dot ml-split-cluster-pane-label__dot--${cluster?.status ?? 'idle'}`}
          aria-hidden
        />
        <span className="ml-split-cluster-pane-label__name">{cluster?.customName ?? clusterId}</span>
        <span className="ml-split-cluster-pane-label__side">
          {pane === 'left' ? t('resourceNav.paneLeft') : t('resourceNav.paneRight')}
        </span>
      </div>
      <div ref={bodyRef} className={`ml-split-cluster-pane${focused ? ' ml-split-cluster-pane--focused' : ''}`}>
        <ClusterView clusterId={clusterId} splitPane={pane} />
      </div>
    </div>
  )
})
