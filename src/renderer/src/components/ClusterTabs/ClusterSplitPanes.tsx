import { useLayoutEffect, useRef, useState } from 'react'
import { Splitter } from 'antd'
import { CLUSTER_SPLIT_PANEL_MIN_PX } from '../../constants/clusterSplitLimits'
import { SPLIT_RATIO_MAX, fitSplitRatio, type SplitPane } from '../../stores/clusterSplit'
import { useClusterStore } from '../../stores/clusterStore'
import { SplitClusterPane } from './SplitClusterPane'

interface ClusterSplitPanesProps {
  leftClusterId: string
  rightClusterId: string
  focusedPane: SplitPane
}

/** Dragging stops where the stored ratio is clamped, so a restart shows the split as it was left. */
const PANEL_MAX = `${SPLIT_RATIO_MAX}%`

/** Left pane's share, in percent, of the pixel sizes the splitter reports. */
function leftShare([left = 0, right = 0]: number[]): number | null {
  return left + right > 0 ? (left / (left + right)) * 100 : null
}

/** Two clusters side by side, with a divider whose position is remembered. */
export function ClusterSplitPanes({
  leftClusterId,
  rightClusterId,
  focusedPane
}: ClusterSplitPanesProps): React.JSX.Element {
  const splitRatio = useClusterStore((s) => s.splitRatio)
  const setSplitRatio = useClusterStore((s) => s.setSplitRatio)
  const hostRef = useRef<HTMLDivElement>(null)
  const [hostWidth, setHostWidth] = useState(0)
  // The ratio while the divider is dragged; the store only gets where it is let go.
  const [dragRatio, setDragRatio] = useState<number | null>(null)

  useLayoutEffect(() => {
    const host = hostRef.current
    if (!host) return
    setHostWidth(host.clientWidth)
    const observer = new ResizeObserver(() => setHostWidth(host.clientWidth))
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  // antd holds a panel to its minimum while it is dragged, not when the sizes it is given already
  // add up. So a ratio saved in a wide window is fitted to this one here, on every width change.
  const left = fitSplitRatio(dragRatio ?? splitRatio, hostWidth, CLUSTER_SPLIT_PANEL_MIN_PX)

  return (
    <div ref={hostRef} className="ml-cluster-workspace-split">
      <Splitter
        style={{ height: '100%' }}
        onResize={(sizes) => setDragRatio(leftShare(sizes))}
        onResizeEnd={(sizes) => {
          const ratio = leftShare(sizes)
          if (ratio != null) setSplitRatio(ratio)
          setDragRatio(null)
        }}
      >
        <Splitter.Panel size={`${left}%`} min={CLUSTER_SPLIT_PANEL_MIN_PX} max={PANEL_MAX}>
          <SplitClusterPane clusterId={leftClusterId} pane="left" focused={focusedPane === 'left'} />
        </Splitter.Panel>
        <Splitter.Panel size={`${100 - left}%`} min={CLUSTER_SPLIT_PANEL_MIN_PX} max={PANEL_MAX}>
          <SplitClusterPane clusterId={rightClusterId} pane="right" focused={focusedPane === 'right'} />
        </Splitter.Panel>
      </Splitter>
    </div>
  )
}
