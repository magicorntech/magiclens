import { useEffect, useState } from 'react'
import { message } from 'antd'
import { useTranslation } from 'react-i18next'
import { whatsNewFor, type WhatsNewEntry } from '@shared/whatsNew'
import { WhatsNewModal } from './components/Update/WhatsNewModal'
import { MotionConfig } from 'framer-motion'
import { useClusterStore } from './stores/clusterStore'
import { useAuthStore } from './stores/authStore'
import { useUpdateStore } from './stores/updateStore'
import { useDisplaySettingsStore } from './stores/displaySettingsStore'
import { useMollyStore, syncMollyWakeWord } from './stores/mollyStore'
import { resolveUserScope, switchWorkspace, reconnectOpenedTabs } from './workspace'
import { scheduleNetworkResumeRecovery } from './networkResume'
import { AppLayout } from './components/Layout/AppLayout'
import { LoadingScreen } from './components/Layout/LoadingScreen'
import { FeatureTourScreen } from './components/Layout/FeatureTourScreen'
import { UpdateNotificationBanner } from './components/Update/UpdateNotificationBanner'
import { GlobalSearchModal } from './components/Search/GlobalSearchModal'
import { useAppShortcuts } from './hooks/useAppShortcuts'
import { useResourceChordStore } from './stores/resourceChordStore'
import { useSettingsUiStore, type SettingsSection } from './stores/settingsUiStore'

function ResourceChordHint(): React.JSX.Element | null {
  const pending = useResourceChordStore((s) => s.pending)
  if (pending.length === 0) return null
  return (
    <div className="ml-chord-hint" role="status">
      {pending.map((key) => key.toUpperCase()).join(' ')}
    </div>
  )
}

export function App(): React.JSX.Element {
  const { t } = useTranslation()
  const initUpdates = useUpdateStore((s) => s.init)
  const hydrateDisplaySettings = useDisplaySettingsStore((s) => s.hydrate)
  const hydrateAuth = useAuthStore((s) => s.hydrate)
  const authHydrated = useAuthStore((s) => s.hydrated)
  const [ready, setReady] = useState(false)
  const [showTour, setShowTour] = useState(false)
  const [whatsNew, setWhatsNew] = useState<{ version: string; entry: WhatsNewEntry } | null>(null)
  const [tourDismissed, setTourDismissed] = useState(false)
  const introTourOpen = useSettingsUiStore((s) => s.introTourOpen)
  const closeIntroTour = useSettingsUiStore((s) => s.closeIntroTour)

  useAppShortcuts()

  useEffect(() => {
    initUpdates()
  }, [])

  useEffect(() => {
    if (!ready) return
    const unsubNav = window.api.molly.onNavigate((target) => {
      useMollyStore.getState().applyNavigate(target)
    })
    const unsubShowHub = window.api.molly.onShowHub(() => {
      useClusterStore.getState().setActiveView('molly')
    })
    // Restore floating Molly HUD if the user left it enabled (always-on-top overlay).
    if (useMollyStore.getState().settings.backgroundHud) {
      void window.api.molly.openHud()
    }
    // Arm wake word only when explicitly enabled (default off — avoids mic flicker).
    window.setTimeout(() => syncMollyWakeWord(), 1500)
    return () => {
      unsubNav()
      unsubShowHub()
    }
  }, [ready])

  // Lid-close / sleep / brief offline leave stale cluster sockets. Rebuild quietly on resume.
  useEffect(() => {
    if (!ready) return

    const unsubPower = window.api.app.onPowerResume(() => {
      scheduleNetworkResumeRecovery('power-resume')
    })

    const onOnline = (): void => {
      scheduleNetworkResumeRecovery('browser-online')
    }
    window.addEventListener('online', onOnline)

    return () => {
      unsubPower()
      window.removeEventListener('online', onOnline)
    }
  }, [ready])

  // Local hang/crash diagnostics — toast with path; nothing is uploaded.
  useEffect(() => {
    return window.api.app.onDiagnosticsSaved((payload) => {
      if (payload.reason === 'manual') return
      message.warning({
        content: `${t('settings.developer.diagnosticsSaved')} (${payload.reason}): ${payload.path}`,
        duration: 8,
        key: 'ml-diagnostics-saved'
      })
    })
  }, [t])

  // The menu-bar widget's gear button asks the main process to focus a Settings section here.
  useEffect(() => {
    return window.api.app.onOpenSettingsSection((section) => {
      useSettingsUiStore.getState().openSettings(section as SettingsSection)
    })
  }, [])

  useEffect(() => {
    let cancelled = false

    async function boot(): Promise<void> {
      try {
        await Promise.all([hydrateDisplaySettings(), hydrateAuth()])
        if (cancelled) return

        const auth = useAuthStore.getState()
        const scope = resolveUserScope(auth.me, auth.offlineMode)
        await switchWorkspace(scope, { reconnect: false })
        if (cancelled) return

        const welcomeStateResult = await window.api.app.getWelcomeState()
        // A brand-new user gets the intro tour. Someone who already knows the app and simply
        // took an update gets that release's highlights instead — `showSplash` covers both
        // cases, so `previousVersion` is what tells them apart.
        const isFirstLaunch = !welcomeStateResult.hasSeenWelcome
        setShowTour(isFirstLaunch && welcomeStateResult.showSplash)
        if (!isFirstLaunch && welcomeStateResult.showSplash) {
          const entry = whatsNewFor(welcomeStateResult.currentVersion)
          // Releases with nothing worth announcing simply mark themselves seen and move on.
          if (entry) {
            setWhatsNew({ version: welcomeStateResult.currentVersion, entry })
          } else {
            void window.api.app.setSplashSeen()
          }
        }
      } catch (err) {
        console.error('[magiclens] boot failed:', err)
      } finally {
        if (!cancelled) {
          // Show UI immediately — cluster reconnect can hang for minutes on unreachable endpoints.
          setReady(true)
          void reconnectOpenedTabs()
        }
      }
    }

    void boot()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!ready) return
    const unsubscribe = useClusterStore.subscribe((state) => {
      void window.api.uiState.set({
        openedTabs: state.openedTabs,
        activeClusterId: state.activeClusterId,
        activeView: state.activeView,
        splitView: state.splitView,
        splitLeftClusterId: state.splitLeftClusterId,
        splitRightClusterId: state.splitRightClusterId,
        focusedSplitPane: state.focusedSplitPane,
        leftSidebarCollapsed: state.leftSidebarCollapsed,
        resourceMenuCollapsed: state.resourceMenuCollapsed
      })
    })
    return unsubscribe
  }, [ready])

  function handleDismissWhatsNew(): void {
    setWhatsNew(null)
    void window.api.app.setSplashSeen()
  }

  function handleFinishTour(): void {
    setTourDismissed(true)
    void window.api.app.setSplashSeen()
    void window.api.app.setWelcomeSeen()
  }

  if (!ready || !authHydrated) return <LoadingScreen />

  if (showTour && !tourDismissed) {
    return (
      <MotionConfig reducedMotion="user">
        <FeatureTourScreen onFinish={handleFinishTour} />
      </MotionConfig>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <AppLayout />
      {introTourOpen ? (
        // Replayed from Settings: drawn over the running app so open clusters and tabs stay as they are.
        <div className="ml-tour-overlay" role="dialog" aria-modal="true">
          <FeatureTourScreen onFinish={closeIntroTour} />
        </div>
      ) : null}
      {whatsNew ? (
        <WhatsNewModal
          version={whatsNew.version}
          entry={whatsNew.entry}
          open
          onClose={handleDismissWhatsNew}
        />
      ) : null}
      <UpdateNotificationBanner />
      <GlobalSearchModal />
      <ResourceChordHint />
    </MotionConfig>
  )
}
