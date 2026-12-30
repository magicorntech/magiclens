import { StrictMode, useEffect, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { ConfigProvider } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { App } from './App'
import { queryClient } from './queries/queryClient'
import { buildAntdTheme, syncDocumentTheme } from './theme'
import { useResolvedDarkMode } from './stores/useResolvedDarkMode'
import { useThemeStore } from './stores/themeStore'
import { useDisplaySettingsStore } from './stores/displaySettingsStore'
import { applyFontEmphasis, uiFontStack } from './theme/fontEmphasis'
import { installTableTitleTips } from './theme/tableTitleTips'
import { defaultUiTypography } from '@shared/types/uiTypography'
import { getAntdLocale } from './i18n/antdLocales'
import {
  parseTopologyPopoutRoute,
  TopologyPopoutApp
} from './components/Topology/TopologyPopoutApp'
import { MenuBarWidgetApp, isMenuBarWidgetRoute } from './components/MenuBarWidget/MenuBarWidgetApp'
import { MollyHudOverlayApp, isMollyHudRoute } from './components/Molly/MollyHudOverlayApp'
import { installDemoShot } from './demoShot'
import './i18n'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/outfit'
import '@fontsource-variable/sora'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import './styles/global.css'
import './styles/sparks.css'
import './styles/devtools-refine.css'
import './styles/sidebar-workspaces.css'
import './styles/motion-budget.css'
import './styles/window-chrome.css'
import './styles/motion-ui.css'
import './styles/search-fields.css'
import './styles/bar-controls.css'
import { startShellSessionSync } from './stores/shellSessionStore'
import './styles/table-sort.css'
import './styles/sessions.css'
// Last: it re-points the frame's surface tokens, so it has to follow every sheet that reads them.
import './styles/liquid-glass.css'
import { installPointerEffects } from './components/ui/motion/pointerEffects'
import { installInputModality } from './components/ui/motion/inputModality'

// Pause ambient CSS animations while the window is in the background (see motion-budget.css).
function syncAppActivity(): void {
  const inactive = document.hidden || !document.hasFocus()
  document.documentElement.classList.toggle('ml-app-inactive', inactive)
}
window.addEventListener('focus', syncAppActivity)
window.addEventListener('blur', syncAppActivity)
document.addEventListener('visibilitychange', syncAppActivity)
syncAppActivity()
installPointerEffects()
installInputModality()
installTableTitleTips()
// The default (balanced) emphasis from the first frame, before saved settings arrive over IPC.
applyFontEmphasis(defaultUiTypography.font, defaultUiTypography.emphasis)

function Root(): React.JSX.Element {
  const { i18n } = useTranslation()
  const isDark = useResolvedDarkMode()
  const lightScheme = useThemeStore((s) => s.lightScheme)
  const darkScheme = useThemeStore((s) => s.darkScheme)
  const customPaletteLight = useThemeStore((s) => s.customPaletteLight)
  const customPaletteDark = useThemeStore((s) => s.customPaletteDark)
  const uiFont = useDisplaySettingsStore((s) => s.uiTypography.font)
  const uiEmphasis = useDisplaySettingsStore((s) => s.uiTypography.emphasis)
  const fontSans = uiFontStack(uiFont, uiEmphasis)
  const colorScheme = isDark ? darkScheme : lightScheme
  const customPalette = isDark ? customPaletteDark : customPaletteLight
  const antdTheme = useMemo(
    () => buildAntdTheme(isDark, colorScheme, customPalette, fontSans),
    [isDark, colorScheme, customPalette, fontSans]
  )
  const antdLocale = useMemo(() => getAntdLocale(i18n.language), [i18n.language])
  const topologyPopout = useMemo(() => parseTopologyPopoutRoute(), [])
  const menuBarWidget = useMemo(() => isMenuBarWidgetRoute(), [])
  const mollyHud = useMemo(() => isMollyHudRoute(), [])

  useEffect(() => {
    syncDocumentTheme(isDark, colorScheme, customPalette, fontSans)
  }, [isDark, colorScheme, customPalette, fontSans])

  return (
    <ConfigProvider theme={antdTheme} locale={antdLocale}>
      {menuBarWidget ? (
        <MenuBarWidgetApp />
      ) : mollyHud ? (
        <MollyHudOverlayApp />
      ) : topologyPopout ? (
        <TopologyPopoutApp
          clusterId={topologyPopout.clusterId}
          namespace={topologyPopout.namespace}
        />
      ) : (
        <App />
      )}
    </ConfigProvider>
  )
}

installDemoShot()
startShellSessionSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Root />
    </QueryClientProvider>
  </StrictMode>
)
