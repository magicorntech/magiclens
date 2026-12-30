import { Component, useEffect, useMemo, useState, type ErrorInfo, type ReactNode } from 'react'
import { Button, Result, Spin, message } from 'antd'
import { useTranslation } from 'react-i18next'
import type { ResourceKind } from '@shared/resourceKinds'
import type { ResourceFocus } from '@shared/types/navigation'
import { useClusterStore } from '../stores/clusterStore'
import { connectCluster } from '../clusterConnect'
import { cssBackgroundImage, normalizeBackgroundPanelOpacity, resolveClusterBackgroundUrl } from '../clusterBackgrounds'
import { AppShell } from '../components/Layout/AppShell'
import { ResourceKindTabs } from '../components/ResourceTable/ResourceKindTabs'
import { ResourceWorkspace } from '../components/Workspace/ResourceWorkspace'
import { useWorkspaceStore } from '../stores/workspaceStore'
import { PortForwardingPage } from '../components/PortForward/PortForwardingPage'
import { DiscoveredApiGroupsPage } from '../components/Discovery/DiscoveredApiGroupsPage'
import { DiscoveredApiVersionsPage } from '../components/Discovery/DiscoveredApiVersionsPage'
import { CustomResourceBrowserPage } from '../components/Discovery/CustomResourceBrowserPage'
import { HelmPackageEditor } from '../components/Helm/HelmPackageEditor'
import { ArgoDashboardPage } from '../components/ArgoCD/ArgoDashboardPage'
import { ArgoApplicationsPage } from '../components/ArgoCD/ArgoApplicationsPage'
import { ArgoApplicationSetsPage } from '../components/ArgoCD/ArgoApplicationSetsPage'
import { ArgoProjectsPage } from '../components/ArgoCD/ArgoProjectsPage'
import { ArgoClustersPage, ArgoRepositoriesPage } from '../components/ArgoCD/ArgoSettingsPages'
import { TopologyPage } from '../components/Topology/TopologyPage'
import { VisualizerPage } from '../components/Visualizer/VisualizerPage'
import { TimelinePage } from '../components/Timeline/TimelinePage'
import { SecurityPage } from '../components/Security/SecurityPage'
import { ClusterAppPage } from '../components/Apps/ClusterAppPage'
import { WorkloadsOverviewPage } from '../components/Overview/WorkloadsOverviewPage'
import { ApplicationsOverviewPage } from '../components/Overview/ApplicationsOverviewPage'
import { ConfigOverviewPage } from '../components/Overview/ConfigOverviewPage'
import { TlsCertsPage } from '../components/Overview/TlsCertsPage'
import { NetworkOverviewPage } from '../components/Overview/NetworkOverviewPage'
import { StorageOverviewPage } from '../components/Overview/StorageOverviewPage'
import { OverviewDetailShell } from '../components/Overview/OverviewDetailShell'
import type { VirtualPageKey } from '../resourceConfig/kinds.renderer'

class ClusterContentErrorBoundary extends Component<
  { children: ReactNode; onReset: () => void },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ClusterView] render crashed', error, info.componentStack)
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div
          className="ml-cluster-view__center"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 20,
            background: 'var(--ml-bg-layout)',
            padding: 24
          }}
        >
          <Result
            status="error"
            title="This view crashed"
            subTitle={this.state.error.message || 'Unknown render error'}
            extra={
              <Button
                type="primary"
                onClick={() => {
                  this.setState({ error: null })
                  this.props.onReset()
                }}
              >
                Open Pods
              </Button>
            }
          />
        </div>
      )
    }
    return this.props.children
  }
}

interface ClusterViewProps {
  clusterId: string
  splitPane?: 'left' | 'right'
}

export function ClusterView({ clusterId, splitPane }: ClusterViewProps): React.JSX.Element {
  const { t } = useTranslation()
  const cluster = useClusterStore((s) => s.clusters.find((c) => c.id === clusterId))
  const setSelectedNamespace = useClusterStore((s) => s.setSelectedNamespace)
  const openResourceKind = useClusterStore((s) => s.openResourceKind)
  const openVirtualPage = useClusterStore((s) => s.openVirtualPage)
  const workspaceEnabled = useWorkspaceStore((s) => s.enabled)
  const navigateToResource = useClusterStore((s) => s.navigateToResource)
  const clearPendingNavigation = useClusterStore((s) => s.clearPendingNavigation)
  const [helmReleaseFocus, setHelmReleaseFocus] = useState<{ namespace: string; name: string } | null>(null)
  const [dynamicResourceFocus, setDynamicResourceFocus] = useState<
    import('@shared/types/navigation').DynamicResourceFocus | null
  >(null)

  const backgroundUrl = useMemo(
    () =>
      cluster
        ? resolveClusterBackgroundUrl({
            backgroundId: cluster.backgroundId,
            backgroundCustomUrl: cluster.backgroundCustomUrl
          })
        : undefined,
    [cluster?.backgroundId, cluster?.backgroundCustomUrl]
  )
  const panelOpacity = normalizeBackgroundPanelOpacity(cluster?.backgroundPanelOpacity)

  useEffect(() => {
    if (!cluster?.pendingNavigation) return
    const pending = cluster.pendingNavigation
    if (pending.virtualPage) openVirtualPage(clusterId, pending.virtualPage)
    if (pending.helmRelease) setHelmReleaseFocus(pending.helmRelease)
    if (pending.dynamicResource) setDynamicResourceFocus(pending.dynamicResource)
    clearPendingNavigation(clusterId)
  }, [cluster?.pendingNavigation, clusterId, clearPendingNavigation, openVirtualPage])

  useEffect(() => {
    if (cluster?.status !== 'idle') return
    void connectCluster(cluster.id, cluster.source, cluster.contextName)
  }, [cluster?.id, cluster?.status, cluster?.source, cluster?.contextName])

  useEffect(() => {
    if (!cluster) return
    // Only the selection is this view's to save. The store merges by key, so the optional fields
    // stay out: sending this copy of them would overwrite what another screen saved. The other
    // keys are here because the update type requires them.
    void window.api.clusterStore.update({
      id: cluster.id,
      customName: cluster.customName,
      contextName: cluster.contextName,
      source: cluster.source,
      isFavorite: cluster.isFavorite,
      selectedNamespace: cluster.selectedNamespace,
      selectedResourceKind: cluster.selectedResourceKind
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cluster?.selectedNamespace, cluster?.selectedResourceKind])

  function wrapWithBackground(children: React.ReactNode): React.JSX.Element {
    return (
      <div
        className={`ml-cluster-view${backgroundUrl ? ' ml-cluster-view--has-bg' : ''}`}
        style={
          backgroundUrl
            ? ({ ['--ml-bg-panel-mix' as string]: `${panelOpacity}%` } as React.CSSProperties)
            : undefined
        }
      >
        {backgroundUrl ? (
          <div
            className="ml-cluster-view__bg"
            style={{ backgroundImage: cssBackgroundImage(backgroundUrl) }}
            aria-hidden
          />
        ) : null}
        <div className="ml-cluster-view__fg">{children}</div>
      </div>
    )
  }

  if (!cluster) return <Spin />

  if (cluster.status === 'disconnected') {
    return wrapWithBackground(
      <div className="ml-cluster-view__center">
        <Result
          status="info"
          title={t('clusterView.disconnectedTitle')}
          subTitle={t('clusterView.disconnectedBody')}
          extra={
            <Button
              type="primary"
              onClick={() => void connectCluster(cluster.id, cluster.source, cluster.contextName)}
            >
              {t('clusterView.connect')}
            </Button>
          }
        />
      </div>
    )
  }

  if (cluster.status === 'error') {
    // A failed connect used to render the same spinner as "connecting", so it looked like it was
    // still trying. Say it failed, show why, and offer the obvious next step.
    const [summary, ...rest] = (cluster.errorMessage ?? '').split(/\n\n/)
    const detail = rest.join('\n\n').trim()
    return wrapWithBackground(
      <div className="ml-cluster-view__center">
        <Result
          status="warning"
          title={t('clusterView.errorTitle')}
          subTitle={<span className="ml-connect-error__summary">{summary || cluster.contextName}</span>}
          extra={
            <div className="ml-connect-error__actions">
              <Button
                type="primary"
                onClick={() => void connectCluster(cluster.id, cluster.source, cluster.contextName)}
              >
                {t('clusterView.retry')}
              </Button>
              {cluster.errorMessage ? (
                <Button
                  onClick={() => {
                    void navigator.clipboard.writeText(cluster.errorMessage ?? '')
                    void message.success(t('clusterView.copied'))
                  }}
                >
                  {t('clusterView.copyDetails')}
                </Button>
              ) : null}
            </div>
          }
        >
          {detail ? <pre className="ml-connect-error__detail">{detail}</pre> : null}
        </Result>
      </div>
    )
  }

  if (cluster.status !== 'connected') {
    const description =
      cluster.status === 'connecting' && cluster.errorMessage
        ? cluster.errorMessage
        : t('clusterView.connecting')
    return wrapWithBackground(
      <div className="ml-cluster-view__center">
        <Spin description={description} />
      </div>
    )
  }

  const selectedNamespace = cluster.selectedNamespace

  function handleNamespaceChange(namespace: string): void {
    setSelectedNamespace(clusterId, namespace)
  }

  function handleOpenResourceKind(kind: ResourceKind): void {
    openResourceKind(clusterId, kind)
  }

  function handleNavigateToResource(focus: ResourceFocus): void {
    navigateToResource(clusterId, focus)
  }

  function handleSelectKind(kind: ResourceKind): void {
    handleOpenResourceKind(kind)
  }

  function handleSelectVirtualPage(key: VirtualPageKey): void {
    openVirtualPage(clusterId, key)
  }

  function renderVirtualPage(page: VirtualPageKey): React.JSX.Element {
    switch (page) {
      case 'applications':
        return (
          <OverviewDetailShell
            clusterId={clusterId}
            isActive
            onOpenResourceKind={handleOpenResourceKind}
          >
            {(handlers) => (
              <ApplicationsOverviewPage
                clusterId={clusterId}
                namespace={selectedNamespace}
                onNavigateToResource={handlers.onNavigateToResource}
              />
            )}
          </OverviewDetailShell>
        )
      case 'workloadsOverview':
        return (
          <OverviewDetailShell
            clusterId={clusterId}
            isActive
            onOpenResourceKind={handleOpenResourceKind}
          >
            {(handlers) => (
              <WorkloadsOverviewPage
                clusterId={clusterId}
                isActive
                {...handlers}
              />
            )}
          </OverviewDetailShell>
        )
      case 'configOverview':
        return (
          <OverviewDetailShell
            clusterId={clusterId}
            isActive
            onOpenResourceKind={handleOpenResourceKind}
          >
            {(handlers) => (
              <ConfigOverviewPage
                clusterId={clusterId}
                isActive
                {...handlers}
              />
            )}
          </OverviewDetailShell>
        )
      case 'networkOverview':
        return (
          <OverviewDetailShell
            clusterId={clusterId}
            isActive
            onOpenResourceKind={handleOpenResourceKind}
          >
            {(handlers) => (
              <NetworkOverviewPage
                clusterId={clusterId}
                isActive
                {...handlers}
              />
            )}
          </OverviewDetailShell>
        )
      case 'storageOverview':
        return (
          <OverviewDetailShell
            clusterId={clusterId}
            isActive
            onOpenResourceKind={handleOpenResourceKind}
          >
            {(handlers) => (
              <StorageOverviewPage
                clusterId={clusterId}
                isActive
                {...handlers}
              />
            )}
          </OverviewDetailShell>
        )
      case 'topology':
        return (
          <TopologyPage
            clusterId={clusterId}
            namespace={selectedNamespace}
            onNamespaceChange={handleNamespaceChange}
          />
        )
      case 'visualizer':
        return <VisualizerPage clusterId={clusterId} />
      case 'eventTimeline':
        return <TimelinePage clusterId={clusterId} onNavigateToResource={handleNavigateToResource} />
      case 'security':
        return <SecurityPage clusterId={clusterId} />
      case 'portForwarding':
        return <PortForwardingPage clusterId={clusterId} />
      case 'gatewayApi':
        return (
          <CustomResourceBrowserPage
            clusterId={clusterId}
            namespace={selectedNamespace}
            initialMode="all"
            groupFilter="gateway.networking.k8s.io"
            brand={t('resourceNav.virtual.gatewayApi')}
            emptyHint={t('gatewayApi.empty')}
          />
        )
      case 'tlsCerts':
        return <TlsCertsPage clusterId={clusterId} onNavigate={handleNavigateToResource} />
      case 'externalSecrets':
        return (
          <CustomResourceBrowserPage
            clusterId={clusterId}
            namespace={selectedNamespace}
            initialMode="all"
            groupFilter="external-secrets.io"
            brand={t('resourceNav.virtual.externalSecrets')}
            emptyHint={t('externalSecrets.empty')}
          />
        )
      case 'discoveredApiGroups':
        return <DiscoveredApiGroupsPage clusterId={clusterId} />
      case 'discoveredApiVersions':
        return <DiscoveredApiVersionsPage clusterId={clusterId} />
      case 'dynamicCustomResources':
      case 'operatorResources':
        return (
          <CustomResourceBrowserPage
            clusterId={clusterId}
            namespace={selectedNamespace}
            initialMode={page === 'operatorResources' ? 'installed' : 'all'}
            initialFocus={dynamicResourceFocus}
            onFocusConsumed={() => setDynamicResourceFocus(null)}
          />
        )
      case 'argoDashboard':
        return (
          <ArgoDashboardPage
            clusterId={clusterId}
            onOpenPage={handleSelectVirtualPage}
          />
        )
      case 'argoApplications':
        return <ArgoApplicationsPage clusterId={clusterId} />
      case 'argoApplicationSets':
        return <ArgoApplicationSetsPage clusterId={clusterId} />
      case 'argoProjects':
        return <ArgoProjectsPage clusterId={clusterId} />
      case 'argoRepositories':
        return <ArgoRepositoriesPage clusterId={clusterId} />
      case 'argoClusters':
        return <ArgoClustersPage clusterId={clusterId} />
      case 'appArgoCd':
      case 'appPrometheus':
      case 'appGrafana':
        return <ClusterAppPage clusterId={clusterId} page={page} />
      case 'helmCharts':
      case 'helmReleases':
        return (
          <HelmPackageEditor
            clusterId={clusterId}
            initialTab={page === 'helmReleases' ? 'releases' : 'charts'}
            onNavigateToResource={handleNavigateToResource}
            initialRelease={helmReleaseFocus}
            onReleaseFocusConsumed={() => setHelmReleaseFocus(null)}
          />
        )
      default:
        return (
          <div className="ml-cluster-view__center">
            <Result
              status="warning"
              title="Unknown page"
              subTitle={`No view for “${String(page)}”. Open Pods or another resource from the sidebar.`}
              extra={
                <Button type="primary" onClick={() => handleOpenResourceKind('Pods')}>
                  Open Pods
                </Button>
              }
            />
          </div>
        )
    }
  }

  return wrapWithBackground(
    <ClusterContentErrorBoundary onReset={() => handleOpenResourceKind('Pods')}>
      <AppShell
        cluster={cluster}
        splitPane={splitPane}
        onNamespaceChange={handleNamespaceChange}
        onSelectKind={handleSelectKind}
        selectedVirtualPage={cluster.selectedVirtualPage}
        onSelectVirtualPage={handleSelectVirtualPage}
      >
        {workspaceEnabled ? (
          <ResourceWorkspace
            // The tab strip is built once per mount and reads the cluster then, so another cluster
            // gets its own instance: one that carried over saved its layout under the old cluster.
            key={clusterId}
            clusterId={clusterId}
            namespace={cluster.selectedNamespace}
            openResourceKinds={cluster.openResourceKinds}
            selectedResourceKind={cluster.selectedResourceKind}
            openVirtualPages={cluster.openVirtualPages}
            selectedVirtualPage={cluster.selectedVirtualPage}
            renderVirtualPage={renderVirtualPage}
          />
        ) : (
          <ResourceKindTabs
            clusterId={clusterId}
            namespace={cluster.selectedNamespace}
            openResourceKinds={cluster.openResourceKinds}
            selectedResourceKind={cluster.selectedResourceKind}
            openVirtualPages={cluster.openVirtualPages}
            selectedVirtualPage={cluster.selectedVirtualPage}
            renderVirtualPage={renderVirtualPage}
          />
        )}
      </AppShell>
    </ClusterContentErrorBoundary>
  )
}
