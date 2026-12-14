import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { Cloud, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TopologyNode, TopologyNodeKind } from '@shared/types/topology'
import { kindIconLucide } from '../../icons/resourceKindIcons'
import { Icon } from '../ui/Icon'
import { topologyNodeAge } from './topologyInsights'
import { topologyToResourceKind } from './topologyResource'

export type TopologyFlowNodeData = {
  topology: TopologyNode
  /** Entrance delay in ms, so the map builds up from left to right. */
  delay?: number
}

type TopologyFlowNode = Node<TopologyFlowNodeData, 'topology'>

/** Workloads get the larger card with replica pips; everything else is compact. */
export function isWorkloadKind(kind: TopologyNodeKind): boolean {
  return kind === 'Deployment' || kind === 'StatefulSet' || kind === 'ReplicaSet'
}

export function topologyNodeSize(kind: TopologyNodeKind): { width: number; height: number } {
  return isWorkloadKind(kind) ? { width: 236, height: 78 } : { width: 212, height: 64 }
}

export function kindIcon(kind: TopologyNodeKind): LucideIcon {
  const resource = topologyToResourceKind(kind)
  return resource ? kindIconLucide[resource] : Cloud
}

const MAX_PIPS = 10

/** One pip per replica (up to 10): filled when ready. */
function ReplicaPips({ ready, desired }: { ready: number; desired: number }): React.JSX.Element {
  const shown = Math.min(desired, MAX_PIPS)
  return (
    <span className="ml-topo-node__pips" aria-hidden>
      {Array.from({ length: shown }, (_, i) => (
        <i key={i} className={i < Math.min(ready, shown) ? 'is-ready' : undefined} />
      ))}
    </span>
  )
}

function NodeMeta({ node }: { node: TopologyNode }): React.JSX.Element | null {
  if (node.replicasDesired !== undefined) {
    const ready = node.replicasReady ?? 0
    return (
      <div className="ml-topo-node__meta">
        {node.replicasDesired > 0 ? <ReplicaPips ready={ready} desired={node.replicasDesired} /> : null}
        <span className="ml-topo-node__mono">
          {ready}/{node.replicasDesired}
        </span>
        <span className="ml-topo-node__sep" aria-hidden>
          ·
        </span>
        <span>{topologyNodeAge(node)}</span>
      </div>
    )
  }
  if (node.kind === 'Service' || node.kind === 'Ingress' || node.kind === 'External') {
    const ports = node.ports ?? []
    const host = node.externalHost
    return (
      <div className="ml-topo-node__meta">
        {host ? <span className="ml-topo-node__mono ml-topo-node__host">{host}</span> : null}
        {ports.slice(0, host ? 1 : 3).map((p) => (
          <span key={p} className="ml-topo-node__chip">
            {p}
          </span>
        ))}
        {ports.length > (host ? 1 : 3) ? (
          <span className="ml-topo-node__more">+{ports.length - (host ? 1 : 3)}</span>
        ) : null}
        {!host && ports.length === 0 ? <span>{node.protocol ?? topologyNodeAge(node)}</span> : null}
      </div>
    )
  }
  const age = topologyNodeAge(node)
  const parts = [node.healthDetail, age === '—' ? undefined : age].filter(Boolean)
  if (parts.length === 0) return null
  return (
    <div className="ml-topo-node__meta">
      {node.healthDetail ? <span className="ml-topo-node__detail">{node.healthDetail}</span> : null}
      {age !== '—' ? <span>{age}</span> : null}
    </div>
  )
}

function TopologyNodeCardInner({ data }: NodeProps<TopologyFlowNode>): React.JSX.Element {
  const { t } = useTranslation()
  const node = data?.topology
  if (!node) {
    return <div className="ml-topo-node ml-topo-node--unknown">—</div>
  }
  const crash = /crashloop/i.test(node.healthDetail ?? '')
  const workload = isWorkloadKind(node.kind)
  return (
    <div
      className={[
        'ml-topo-node',
        `ml-topo-node--${node.kind.toLowerCase()}`,
        workload ? 'ml-topo-node--workload' : 'ml-topo-node--compact',
        `is-${node.status}`,
        crash ? 'is-crash' : ''
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ '--ml-topo-delay': `${data.delay ?? 0}ms` } as React.CSSProperties}
      title={node.healthDetail || undefined}
    >
      <Handle type="target" position={Position.Left} className="ml-topo-handle" />
      <span className="ml-topo-node__icon" aria-hidden>
        <Icon icon={kindIcon(node.kind)} variant="detail" />
      </span>
      <div className="ml-topo-node__body">
        <div className="ml-topo-node__top">
          <span className="ml-topo-node__kind">{node.kind}</span>
          <span className="ml-topo-node__status">
            <i aria-hidden />
            {t(`topology.health.${node.status}`)}
          </span>
        </div>
        <div className="ml-topo-node__name">{node.name}</div>
        <NodeMeta node={node} />
      </div>
      <Handle type="source" position={Position.Right} className="ml-topo-handle" />
    </div>
  )
}

export const TopologyNodeCard = memo(TopologyNodeCardInner)
