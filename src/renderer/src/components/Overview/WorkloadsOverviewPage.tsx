import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ResourceKind } from '@shared/resourceKinds'
import type { ResourceFocus } from '@shared/types/navigation'
import type { ResourceListItem } from '@shared/types/resource'
import { useResourceList } from '../../queries/useResourceList'
import { LoadingState } from '../ResourceTable/EmptyErrorStates'
import { OverviewPage } from './OverviewPage'
import { OverviewDashboard } from '../Dashboard/OverviewDashboard'
import type { DashboardWidgetDef } from '../Dashboard/dashboardLayout'
import type { WidgetShell } from '../Dashboard/Widget'
import {
  JobsWidget,
  NamespaceSpreadWidget,
  PodPhasesWidget,
  ProblemsWidget,
  ReplicaReadinessWidget,
  RestartsWidget,
  WorkloadHealthWidget,
  WorkloadKindsWidget
} from './workloads/WorkloadsWidgets'
import {
  WORKLOAD_KINDS,
  isUnhealthy,
  replicaGaps,
  restartsOf,
  workloadsByNamespace,
  type ProblemWorkload,
  type WorkloadLists
} from './workloads/workloadsModel'
import './workloads/workloads.css'

interface WorkloadsOverviewPageProps {
  clusterId: string
  isActive: boolean
  onOpenResourceKind: (kind: ResourceKind) => void
  onNavigateToResource: (focus: ResourceFocus, item?: ResourceListItem) => void
}

type WorkloadsWidgetId = 'health' | 'kinds' | 'podPhases' | 'problems' | 'replicas' | 'namespaces' | 'restarts' | 'jobs'

const LAYOUT_VERSION = 1

const WIDGETS: readonly DashboardWidgetDef<WorkloadsWidgetId>[] = [
  { id: 'health', span: 12, min: 6, max: 12 },
  { id: 'kinds', span: 8, min: 4, max: 12 },
  { id: 'podPhases', span: 4, min: 3, max: 8 },
  { id: 'problems', span: 8, min: 6, max: 12 },
  { id: 'replicas', span: 4, min: 3, max: 8 },
  { id: 'namespaces', span: 4, min: 4, max: 12 },
  { id: 'restarts', span: 4, min: 3, max: 12 },
  { id: 'jobs', span: 4, min: 4, max: 12 }
]

export function WorkloadsOverviewPage({
  clusterId,
  isActive,
  onOpenResourceKind,
  onNavigateToResource
}: WorkloadsOverviewPageProps): React.JSX.Element {
  const { t } = useTranslation()

  const deploy = useResourceList(clusterId, 'ALL', 'Deployments', isActive)
  const sts = useResourceList(clusterId, 'ALL', 'StatefulSets', isActive)
  const ds = useResourceList(clusterId, 'ALL', 'DaemonSets', isActive)
  const rs = useResourceList(clusterId, 'ALL', 'ReplicaSets', isActive)
  const jobs = useResourceList(clusterId, 'ALL', 'Jobs', isActive)
  const cron = useResourceList(clusterId, 'ALL', 'CronJobs', isActive)
  const pods = useResourceList(clusterId, 'ALL', 'Pods', isActive)

  const lists = useMemo((): WorkloadLists => {
    const pick = (data: typeof deploy.data): ResourceListItem[] => (data && !('error' in data) ? data.items : [])
    return {
      Deployments: pick(deploy.data),
      StatefulSets: pick(sts.data),
      DaemonSets: pick(ds.data),
      ReplicaSets: pick(rs.data),
      Jobs: pick(jobs.data),
      CronJobs: pick(cron.data),
      Pods: pick(pods.data)
    }
  }, [deploy.data, sts.data, ds.data, rs.data, jobs.data, cron.data, pods.data])

  const loading =
    deploy.isLoading || sts.isLoading || ds.isLoading || rs.isLoading || jobs.isLoading || cron.isLoading

  const unhealthy = useMemo(
    (): ProblemWorkload[] =>
      WORKLOAD_KINDS.flatMap((kind) => lists[kind].filter(isUnhealthy).map((item) => ({ kind, item }))),
    [lists]
  )
  const replicas = useMemo(() => replicaGaps(lists), [lists])
  const restartPods = useMemo(
    () =>
      lists.Pods.filter((p) => restartsOf(p) >= 5)
        .sort((a, b) => restartsOf(b) - restartsOf(a))
        .slice(0, 12),
    [lists.Pods]
  )
  const nsRows = useMemo(() => workloadsByNamespace(lists), [lists])

  const total = WORKLOAD_KINDS.reduce((sum, k) => sum + lists[k].length, 0)
  if (loading && total === 0) return <LoadingState />

  const titleOf = (id: WorkloadsWidgetId): string => t(`workloadsOverview.widgetTitles.${id}`)

  function renderWidget(id: WorkloadsWidgetId, shell: WidgetShell): React.ReactNode {
    switch (id) {
      case 'health':
        return (
          <WorkloadHealthWidget
            shell={shell}
            lists={lists}
            unhealthy={unhealthy}
            replicas={replicas}
            restartPods={restartPods}
            onOpenKind={onOpenResourceKind}
            onNavigate={onNavigateToResource}
          />
        )
      case 'kinds':
        return <WorkloadKindsWidget shell={shell} lists={lists} onOpenKind={onOpenResourceKind} />
      case 'podPhases':
        return <PodPhasesWidget shell={shell} pods={lists.Pods} onOpenPods={() => onOpenResourceKind('Pods')} />
      case 'problems':
        return <ProblemsWidget shell={shell} problems={unhealthy} onNavigate={onNavigateToResource} />
      case 'replicas':
        return <ReplicaReadinessWidget shell={shell} gaps={replicas.gaps} onNavigate={onNavigateToResource} />
      case 'namespaces':
        return <NamespaceSpreadWidget shell={shell} rows={nsRows} />
      case 'restarts':
        return <RestartsWidget shell={shell} pods={restartPods} onNavigate={onNavigateToResource} />
      case 'jobs':
        return (
          <JobsWidget
            shell={shell}
            jobs={lists.Jobs}
            cronJobs={lists.CronJobs}
            onOpenKind={onOpenResourceKind}
            onNavigate={onNavigateToResource}
          />
        )
    }
  }

  return (
    <OverviewPage>
      <OverviewDashboard
        pageId="workloadsOverview"
        widgets={WIDGETS}
        version={LAYOUT_VERSION}
        titleOf={titleOf}
        render={renderWidget}
      />
    </OverviewPage>
  )
}
