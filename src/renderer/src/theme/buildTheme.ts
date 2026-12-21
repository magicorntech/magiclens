import { theme as antdThemeApi } from 'antd'
import type { ThemeConfig } from 'antd'
import type { CustomThemeColors } from './colorUtils'
import type { ColorSchemeId } from './schemes'
import { getSchemeTokens } from './schemes'
import { tokensToAppPalette } from './presets'
import { mixHex, readableOn, withAlpha } from './colorUtils'
import { syncWindowChrome } from './windowChrome'
import { typography, radius } from '../design-system/tokens'

export function buildAntdTheme(
  isDark: boolean,
  colorScheme: ColorSchemeId = isDark ? 'midnight' : 'cloud',
  customAccent?: string | CustomThemeColors,
  fontSans?: string
): ThemeConfig {
  const t = getSchemeTokens(colorScheme, isDark, customAccent)
  const p = tokensToAppPalette(t)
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
    // text pairs stay the contrast-checked preset values in all six themes.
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
      colorBgElevated: t.surface.surfaceElevated,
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
      controlItemBgHover: t.interactive.hover,
      controlItemBgActive: t.interactive.selected,
      controlItemBgActiveHover: t.interactive.selected,
      controlOutline: withAlpha(t.interactive.focusRing, 0.35),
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
      boxShadowSecondary: `0 0 0 1px ${t.border.default}`
    },
    components: {
      Tooltip: {
        borderRadius: radius.sm
      },
      Badge: { colorTextLightSolid: onDanger },
      Checkbox: { colorWhite: t.brand.onPrimary },
      Radio: { buttonSolidCheckedColor: t.brand.onPrimary },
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
        itemSelectedBg: t.surface.surfaceSelected,
        itemHoverBg: t.interactive.hover,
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
        inkBarColor: t.brand.primary,
        horizontalMargin: '0'
      },
      Table: {
        headerBg: t.surface.surface,
        headerColor: t.text.secondary,
        // Hover must not look like selection: selected rows use surfaceSelected.
        rowHoverBg: t.surface.surfaceHover,
        rowSelectedBg: t.surface.surfaceSelected,
        rowSelectedHoverBg: t.surface.surfaceSelected,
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
        activeShadow: `0 0 0 2px ${withAlpha(t.interactive.focusRing, 0.25)}`,
        borderRadius: radius.sm,
        hoverBorderColor: t.text.muted,
        activeBorderColor: t.border.focus
      },
      Select: {
        optionSelectedBg: t.surface.surfaceSelected,
        optionActiveBg: t.interactive.hover
      },
      Modal: {
        borderRadiusLG: radius.md,
        headerBg: t.surface.surfaceElevated,
        contentBg: t.surface.surfaceElevated,
        footerBg: t.surface.surfaceElevated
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

  const vars: Record<string, string> = {
    // Brand and interaction
    '--ml-primary': t.brand.primary,
    '--ml-primary-hover': t.brand.primaryHover,
    '--ml-primary-active': t.brand.primaryActive,
    '--ml-on-primary': t.brand.onPrimary,
    // Text on the solid danger fill (count badges, destructive confirm buttons).
    '--ml-on-danger': readableOn(t.semantic.danger.solid, [t.text.primary, t.text.inverse]),
    '--ml-brand-secondary': t.brand.secondary,
    '--ml-brand-accent': t.brand.accent,
    '--ml-focus-ring': t.interactive.focusRing,
    '--ml-selection-bg': t.interactive.selected,
    '--ml-interactive-hover': t.interactive.hover,
    '--ml-interactive-active': t.interactive.active,
    '--ml-interactive-disabled': t.interactive.disabled,
    // Surfaces
    '--ml-bg-layout': t.surface.background,
    '--ml-bg-secondary': t.surface.backgroundSecondary,
    '--ml-bg-header': t.surface.header,
    '--ml-bg-container': t.surface.surface,
    '--ml-panel-bg': t.surface.surface,
    '--ml-bg-elevated': t.surface.surfaceElevated,
    '--ml-bg-spotlight': p.bgSpotlight,
    '--ml-bg-hover': t.surface.surfaceHover,
    '--ml-bg-active': t.surface.surfaceActive,
    '--ml-bg-selected': t.surface.surfaceSelected,
    '--ml-overlay': t.surface.surfaceOverlay,
    // Text
    '--ml-text': t.text.primary,
    '--ml-text-secondary': t.text.secondary,
    '--ml-text-tertiary': t.text.muted,
    '--ml-text-muted': t.text.muted,
    '--ml-text-disabled': t.text.disabled,
    '--ml-text-inverse': t.text.inverse,
    // Borders
    '--ml-border': t.border.default,
    '--ml-border-secondary': t.border.subtle,
    '--ml-border-strong': t.border.strong,
    '--ml-border-focus': t.border.focus,
    // Sidebars
    '--ml-sidebar-bg': t.surface.sidebar,
    '--ml-sidebar-text': t.text.primary,
    '--ml-sidebar-muted': t.text.secondary,
    '--ml-sidebar-subtle': t.text.muted,
    '--ml-sidebar-divider': t.border.subtle,
    '--ml-sidebar-hover': t.interactive.hover,
    '--ml-sidebar-active': t.interactive.active,
    '--ml-sidebar-control-bg': t.surface.surface,
    '--ml-sidebar-control-border': t.border.default,
    // Two-tone chrome: the workspace dock keeps the sidebar tone, the resource menu sits one
    // step up on the surface tone so the two columns read as separate panels.
    '--ml-resource-sider-bg': t.surface.surface,
    // Terminals stay dark in every theme
    '--ml-terminal-bg': p.terminalBg,
    '--ml-terminal-fg': p.terminalFg,
    '--ml-terminal-muted': p.terminalMuted,
    // Elevation
    '--ml-shadow-sm': 'none',
    '--ml-shadow-md': 'none',
    '--ml-shadow-lg': `0 0 0 1px ${t.border.default}`,
    '--ml-splash-accent': t.brand.primary,
    '--ml-splash-accent-2': t.brand.primaryHover,
    '--ml-glass-bg': withAlpha(t.surface.sidebar, isDark ? 0.88 : 0.92),
    '--ml-glass-border': t.border.subtle,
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

  // Status: same meaning in every theme (see the brand skill's color-system.md).
  for (const [name, tone] of Object.entries(t.semantic)) {
    vars[`--ml-status-${name}-fg`] = tone.fg
    vars[`--ml-status-${name}-bg`] = tone.bg
    vars[`--ml-status-${name}-border`] = tone.border
    vars[`--ml-status-${name}-solid`] = tone.solid
    vars[`--ml-status-${name}-solid-hover`] = tone.solidHover
  }
  vars['--ml-success'] = t.semantic.success.solid
  vars['--ml-warning'] = t.semantic.warning.solid
  vars['--ml-error'] = t.semantic.danger.solid
  vars['--ml-info'] = t.semantic.info.solid

  // Charts: series order is fixed (1 CPU, 2 Memory, 3 Network, 4 Storage).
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
