import { ClusterHeaderTabs } from './ClusterHeaderTabs'

const IS_MAC = navigator.platform.includes('Mac')

/**
 * Shared top chrome: search/actions always. The strip is the window title bar: empty space
 * drags the window, tabs and actions opt out with `titlebar-no-drag`.
 * Cluster tabs only while activeView is `tabs` (not on Clusters / Sparks / Molly).
 */
export function ClusterTabStrip(): React.JSX.Element {
  return (
    <div
      className={`ml-cluster-tab-strip ml-cluster-tab-strip--browser titlebar-drag-region${
        IS_MAC ? ' ml-cluster-tab-strip--traffic' : ''
      }`}
    >
      <div className="ml-cluster-tab-strip-tabs">
        <ClusterHeaderTabs />
      </div>
    </div>
  )
}
