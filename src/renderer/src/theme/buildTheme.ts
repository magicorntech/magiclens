import { theme as antdThemeApi } from 'antd'
import type { ThemeConfig } from 'antd'
import type { CustomThemeColors } from './colorUtils'
import type { ColorSchemeId } from './schemes'
import { getSchemeTokens } from './schemes'
import { tokensToAppPalette } from './presets'
import { mixHex, readableOn, withAlpha } from './colorUtils'
import { syncWindowChrome } from './windowChrome'
import { deriveSemanticTokens, semanticCssVars } from './semanticTokens'
import { typography, radius } from '../design-system/tokens'

export function buildAntdTheme(
  isDark: boolean,
  colorScheme: ColorSchemeId = isDark ? 'midnight' : 'cloud',
  customAccent?: string | CustomThemeColors,
  fontSans?: string
): ThemeConfig {
  const t = getSchemeTokens(colorScheme, isDark, customAccent)
  const p = tokensToAppPalette(t)
  const x = deriveSemanticTokens(t)
  // antd draws tooltips, badges and solid tags with colorTextLightSolid on their own fill, so
  // each gets whichever text ink (theme text or its inverse) reads best on that fill. Text on
  // the brand fill is onPrimary, set per component below (light accents need dark text).
  const inks = [t.text.primary, t.text.inverse]
  const spotlight = isDark ? t.surface.surfaceActive : t.text.primary
  const onSpotlight = readableOn(spotlight, inks)
  const onDanger = readableOn(t.semantic.danger.solid, inks)

  return {
    algorithm: isDark ? antdThemeApi.darkAlgorithm : antdThemeApi.defaultAlgorithm,
    // Every color is passed explicitly so antd does not derive tints of its own: status and
    // text pairs stay the contrast-checked preset values in all 19 themes.
    token: {
      colorPrimary: t.brand.primary,
      colorPrimaryHover: t.brand.primaryHover,
      colorPrimaryActive: t.brand.primaryActive,
      colorTextLightSolid: onSpotlight,
      colorLink: t.brand.primary,
      colorLinkHover: t.brand.primaryHover,
      colorLinkActive: t.brand.primaryActive,
      colorInfo: t.semantic.info.solid,
      colorSuccess: t.semantic.success.solid,
      colorWarning: t.semantic.warning.solid,
      colorError: t.semantic.danger.solid,
      colorInfoBg: t.semantic.info.bg,
      colorSuccessBg: t.semantic.success.bg,
      colorWarningBg: t.semantic.warning.bg,
      colorErrorBg: t.semantic.danger.bg,
      colorInfoBorder: t.semantic.info.border,
      colorSuccessBorder: t.semantic.success.border,
      colorWarningBorder: t.semantic.warning.border,
      colorErrorBorder: t.semantic.danger.border,
      colorInfoText: t.semantic.info.fg,
      colorSuccessText: t.semantic.success.fg,
      colorWarningText: t.semantic.warning.fg,
      colorErrorText: t.semantic.danger.fg,
      colorBgLayout: t.surface.background,
      colorBgContainer: t.surface.surface,
      colorBgElevated: x.surfaces.panelRaised,
      colorBgSpotlight: spotlight,
      colorBgMask: t.surface.surfaceOverlay,
      colorBgContainerDisabled: t.interactive.disabled,
      colorBorder: t.border.default,
      colorBorderSecondary: t.border.subtle,
      colorText: t.text.primary,
      colorTextSecondary: t.text.secondary,
      colorTextTertiary: t.text.muted,
      colorTextQuaternary: t.text.disabled,
      colorTextDisabled: t.text.disabled,
      colorTextPlaceholder: t.text.muted,
      controlItemBgHover: x.interaction.hoverBackground,
      controlItemBgActive: x.interaction.selectedBackground,
      controlItemBgActiveHover: x.interaction.selectedBackground,
      controlOutline: withAlpha(x.interaction.focusRing, 0.35),
      colorPrimaryBorder: x.interaction.selectedBorder,
      colorPrimaryBg: x.accent.subtle,
      colorPrimaryBgHover: x.accent.muted,
      borderRadius: radius.sm,
      borderRadiusLG: radius.md,
      borderRadiusSM: radius.xs,
      // No borders anywhere: surfaces separate by background contrast instead. Inputs opt back
      // in below, and focus shows through activeShadow / the focus ring.
      lineWidth: 0,
      wireframe: false,
      fontFamily: fontSans ?? typography.fontSans,
      fontFamilyCode: typography.fontMono,
      fontSize: 13,
      controlHeight: 32,
      motionDurationMid: '0.18s',
      motionEaseInOut: 'cubic-bezier(0.22, 1, 0.36, 1)',
      // Raised layers (dropdowns, popovers, dialogs): hairline ring plus one soft shadow.
      boxShadowSecondary: x.elevation.raised,
      boxShadow: x.elevation.raised
    },
    components: {
      Tooltip: {
        borderRadius: radius.sm
      },
      Badge: { colorTextLightSolid: onDanger },
      // Like inputs, check and radio boxes need a real 3:1 outline: with the global lineWidth 0
      // an unchecked box vanished on light panels (WCAG 1.4.11 non-text contrast).
      Checkbox: { colorWhite: t.brand.onPrimary, lineWidth: 1, colorBorder: t.border.strong },
      Radio: { buttonSolidCheckedColor: t.brand.onPrimary, lineWidth: 1, colorBorder: t.border.strong },
      Steps: { colorTextLightSolid: t.brand.onPrimary },
      FloatButton: { colorTextLightSolid: t.brand.onPrimary },
      Layout: {
        siderBg: t.surface.sidebar,
        headerBg: t.surface.surface,
        bodyBg: t.surface.background,
        triggerBg: t.surface.surfaceElevated
      },
      Menu: {
        itemBg: 'transparent',
        subMenuItemBg: 'transparent',
        itemSelectedBg: x.surfaces.sidebarActive,
        itemHoverBg: x.surfaces.sidebarHover,
        itemActiveBg: x.surfaces.sidebarActive,
        itemSelectedColor: t.text.primary,
        itemColor: t.text.secondary,
        itemHeight: 34,
        iconSize: 16,
        fontSize: 13,
        activeBarBorderWidth: 0
      },
      Tabs: {
        cardBg: t.surface.surface,
        itemSelectedColor: t.text.primary,
        itemColor: t.text.secondary,
        itemHoverColor: t.text.primary,
        inkBarColor: x.tabs.activeIndicator,
        horizontalMargin: '0'
      },
      Table: {
        headerBg: x.table.header,
        headerColor: x.table.headerForeground,
        headerSortActiveBg: x.table.header,
        headerSortHoverBg: x.table.header,
        bodySortBg: 'transparent',
        // Hover must not look like selection: selected rows use the accent-tinted panel.
        rowHoverBg: x.table.rowHover,
        rowSelectedBg: x.table.rowSelected,
        rowSelectedHoverBg: x.table.rowSelected,
        borderColor: 'transparent',
        headerBorderRadius: 0,
        cellPaddingBlock: 6,
        cellPaddingInline: 12,
        lineWidth: 0,
        lineType: 'solid'
      },
      // One button system (brand skill, component-standards.md): primary = brand fill; default =
      // surface + 1px border, so it reads as a button on any panel; text = no chrome until hover;
      // danger = red text/border, solid only for the confirming action. Heights 26 / 32 / 38.
      Button: {
        primaryShadow: 'none',
        defaultShadow: 'none',
        dangerShadow: 'none',
        fontWeight: 500,
        lineWidth: 1,
        controlHeight: 32,
        controlHeightSM: 26,
        controlHeightLG: 38,
        borderRadius: radius.sm,
        borderRadiusSM: radius.xs + 1,
        borderRadiusLG: radius.md,
        paddingInline: 12,
        paddingInlineSM: 8,
        paddingInlineLG: 16,
        contentFontSize: 13,
        contentFontSizeSM: 12,
        iconGap: 6,
        primaryColor: t.brand.onPrimary,
        dangerColor: onDanger,
        defaultBg: t.surface.surface,
        defaultBorderColor: t.border.default,
        defaultColor: t.text.primary,
        defaultHoverBg: t.surface.surfaceHover,
        defaultHoverBorderColor: mixHex(t.border.default, t.border.strong, 0.45),
        defaultHoverColor: t.text.primary,
        defaultActiveBg: t.surface.surfaceActive,
        defaultActiveBorderColor: mixHex(t.border.default, t.border.strong, 0.6),
        defaultActiveColor: t.text.primary,
        defaultBgDisabled: t.interactive.disabled,
        borderColorDisabled: t.border.subtle,
        textTextColor: t.text.secondary,
        textTextHoverColor: t.text.primary,
        textTextActiveColor: t.text.primary,
        textHoverBg: t.interactive.hover
      },
      Tag: {
        defaultBg: p.bgSpotlight,
        defaultColor: t.text.secondary,
        borderRadiusSM: radius.sm
      },
      Segmented: {
        trackBg: p.bgSpotlight,
        itemSelectedBg: t.surface.surface,
        itemColor: t.text.secondary,
        itemHoverColor: t.text.primary,
        itemSelectedColor: t.text.primary,
        borderRadius: radius.sm,
        borderRadiusSM: radius.xs
      },
      Input: {
        // Unlike buttons/cards/tables, fields need a real outline: an empty input otherwise has
        // no way to say "type here" against the page.
        lineWidth: 1,
        colorBorder: t.border.strong,
        activeShadow: `0 0 0 2px ${withAlpha(x.interaction.focusRing, 0.25)}`,
        borderRadius: radius.sm,
        hoverBorderColor: t.text.muted,
        activeBorderColor: x.borders.focus
      },
      Select: {
        optionSelectedBg: x.interaction.selectedBackground,
        optionSelectedColor: x.interaction.selectedForeground,
        optionActiveBg: x.interaction.hoverBackground
      },
      Dropdown: {
        controlItemBgHover: x.interaction.hoverBackground,
        controlItemBgActive: x.interaction.selectedBackground
      },
      Popover: { colorBgElevated: x.surfaces.panelRaised },
      Modal: {
        borderRadiusLG: radius.md,
        headerBg: x.surfaces.panelRaised,
        contentBg: x.surfaces.panelRaised,
        footerBg: x.surfaces.panelRaised
      },
      Drawer: {
        borderRadiusLG: radius.md
      },
      Card: {
        borderRadiusLG: radius.md,
        boxShadowTertiary: 'none',
        lineWidth: 0
      },
      Progress: {
        defaultColor: t.brand.primary,
        remainingColor: t.surface.surfaceActive
      }
    }
  }
}

/** Pushes the theme tokens to CSS custom properties for every non-antd surface. */
export function syncDocumentTheme(
  isDark: boolean,
  colorScheme: ColorSchemeId = isDark ? 'midnight' : 'cloud',
  customAccent?: string | CustomThemeColors,
  fontSans?: string
): void {
  const t = getSchemeTokens(colorScheme, isDark, customAccent)
  const p = tokensToAppPalette(t)
  const root = document.documentElement
  root.setAttribute('data-theme', isDark ? 'dark' : 'light')
  root.setAttribute('data-theme-preset', colorScheme)
  root.style.colorScheme = isDark ? 'dark' : 'light'

  const x = deriveSemanticTokens(t)
  const side = t.sidebarText ?? { primary: t.text.primary, secondary: t.text.secondary, muted: t.text.muted }

  // Semantic tokens first (semanticTokens.ts), then the older --ml-* names as aliases of them, so
  // existing stylesheets and new ones resolve to the same values.
  const vars: Record<string, string> = {
    ...semanticCssVars(x),
    // Brand and interaction (aliases)
    '--ml-primary': x.accent.base,
    '--ml-primary-hover': x.accent.hover,
    '--ml-primary-active': x.accent.active,
    '--ml-on-primary': x.accent.foreground,
    // Text on the solid danger fill (count badges, destructive confirm buttons).
    '--ml-on-danger': readableOn(t.semantic.danger.solid, [t.text.primary, t.text.inverse]),
    '--ml-brand-secondary': t.brand.secondary,
    '--ml-brand-accent': t.brand.accent,
    '--ml-selection-bg': x.interaction.selectedBackground,
    '--ml-interactive-hover': t.interactive.hover,
    '--ml-interactive-active': t.interactive.active,
    '--ml-interactive-disabled': x.interaction.disabledBackground,
    // Surfaces (aliases)
    '--ml-bg': x.surfaces.background,
    '--ml-bg-layout': x.surfaces.background,
    '--ml-bg-subtle': x.surfaces.backgroundSubtle,
    '--ml-bg-secondary': x.surfaces.backgroundSubtle,
    '--ml-bg-header': t.surface.header,
    '--ml-bg-container': x.surfaces.panel,
    '--ml-panel-bg': x.surfaces.panel,
    '--ml-bg-elevated': x.surfaces.panelRaised,
    '--ml-bg-spotlight': p.bgSpotlight,
    '--ml-bg-hover': x.surfaces.panelHover,
    '--ml-bg-active': t.surface.surfaceActive,
    '--ml-bg-selected': x.surfaces.panelSelected,
    // Text (aliases)
    '--ml-text': x.typography.primary,
    '--ml-text-tertiary': x.typography.muted,
    // Borders (aliases)
    '--ml-border': x.borders.default,
    '--ml-border-secondary': x.borders.subtle,
    // Sidebars
    '--ml-sidebar-bg': x.surfaces.sidebar,
    '--ml-sidebar-text': side.primary,
    '--ml-sidebar-muted': side.secondary,
    '--ml-sidebar-subtle': side.muted,
    '--ml-sidebar-divider': x.borders.subtle,
    '--ml-sidebar-hover': x.surfaces.sidebarHover,
    '--ml-sidebar-active': x.surfaces.sidebarActive,
    '--ml-sidebar-control-bg': x.surfaces.panel,
    '--ml-sidebar-control-border': x.borders.default,
    // Two-tone chrome: the workspace dock keeps the sidebar tone, the resource menu sits one
    // step up on the panel tone so the two columns read as separate panels.
    '--ml-resource-sider-bg': x.surfaces.panel,
    // Terminals stay dark in every theme
    '--ml-terminal-bg': p.terminalBg,
    '--ml-terminal-fg': p.terminalFg,
    '--ml-terminal-muted': p.terminalMuted,
    // Elevation: flat at rest; raised layers get a hairline ring and one soft shadow.
    '--ml-shadow-sm': 'none',
    '--ml-shadow-md': x.elevation.ring,
    '--ml-shadow-lg': x.elevation.raised,
    '--ml-splash-accent': x.accent.base,
    '--ml-splash-accent-2': x.accent.hover,
    '--ml-glass-bg': withAlpha(x.surfaces.sidebar, isDark ? 0.88 : 0.92),
    '--ml-glass-border': x.borders.subtle,
    // Shape and spacing
    '--ml-radius-sm': '0px',
    '--ml-radius-md': '0px',
    '--ml-radius-lg': '0px',
    '--ml-radius-xl': '0px',
    '--ml-radius-xs': '0px',
    '--ml-spacing-xs': '4px',
    '--ml-spacing-sm': '8px',
    '--ml-spacing-md': '16px',
    '--ml-spacing-lg': '24px',
    '--ml-spacing-xl': '32px',
    '--ml-spacing-2xl': '40px',
    '--ml-spacing-3xl': '48px',
    '--ml-icon-gap': '8px',
    '--ml-icon-label-gap': '8px',
    '--ml-page-padding': '16px',
    '--ml-card-padding': '16px',
    '--ml-toolbar-spacing': '8px',
    '--ml-component-spacing': '8px',
    '--ml-resource-sider-width': '260px',
    // One width for cluster tabs and resource tabs, so the two rows line up.
    '--ml-tab-width': '184px',
    '--ml-font-sans': fontSans ?? typography.fontSans,
    '--ml-font-mono': typography.fontMono
  }

  // Charts: one adapter (components/ui/chart/chartTheme.ts) reads the same values for canvases.
  // Series order is fixed (1 CPU, 2 Memory, 3 Network, 4 Storage).
  t.chart.series.forEach((color, i) => {
    vars[`--ml-chart-${i + 1}`] = color
  })
  vars['--ml-chart-grid'] = t.chart.grid
  vars['--ml-chart-axis'] = t.chart.axis
  vars['--ml-chart-tooltip-bg'] = t.chart.tooltipBg
  vars['--ml-chart-tooltip-fg'] = t.chart.tooltipFg

  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value)
  }

  // The tab strip (painted with the app background) is the title bar; match native controls.
  syncWindowChrome(t.surface.background, t.text.primary, isDark)
}
