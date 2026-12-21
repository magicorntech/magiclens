import { memo, useMemo, type CSSProperties } from 'react'
import type { ThemeTokens } from '../../theme/presets'
import { deriveSemanticTokens } from '../../theme/semanticTokens'

/**
 * A miniature MagicLens dashboard painted with a theme's own semantic tokens (the same
 * deriveSemanticTokens() output the live app uses), so a card shows what the app will look like:
 * sidebar with the active item, header with tabs, two metric cards (CPU = series 1, Memory =
 * series 2), a table with a selected row and status badges, and a small chart.
 */
function previewVars(t: ThemeTokens): CSSProperties {
  const x = deriveSemanticTokens(t)
  const side = t.sidebarText ?? { primary: t.text.primary, secondary: t.text.secondary, muted: t.text.muted }
  return {
    '--pv-bg': x.surfaces.background,
    '--pv-sidebar': x.surfaces.sidebar,
    '--pv-sidebar-text': side.secondary,
    '--pv-sidebar-active': x.surfaces.sidebarActive,
    '--pv-panel': x.surfaces.panel,
    '--pv-header': x.table.header,
    '--pv-selected': x.table.rowSelected,
    '--pv-divider': x.table.divider,
    '--pv-border': x.borders.subtle,
    '--pv-text': x.typography.primary,
    '--pv-muted': x.typography.muted,
    '--pv-accent': x.accent.base,
    '--pv-indicator': x.accent.indicator,
    '--pv-tab-active': x.tabs.activeBackground,
    '--pv-cpu': t.chart.series[0],
    '--pv-memory': t.chart.series[1],
    '--pv-grid': t.chart.grid,
    '--pv-success-bg': x.status.success.background,
    '--pv-success-fg': x.status.success.foreground,
    '--pv-success': x.status.success.solid,
    '--pv-pending-bg': x.status.pending.background,
    '--pv-pending-fg': x.status.pending.foreground,
    '--pv-pending': x.status.pending.solid,
    '--pv-danger-bg': x.status.danger.background,
    '--pv-danger-fg': x.status.danger.foreground,
    '--pv-danger': x.status.danger.solid
  } as CSSProperties
}

const ROWS = [
  { tone: 'success', width: 54 },
  { tone: 'success', width: 44, selected: true },
  { tone: 'pending', width: 50 },
  { tone: 'danger', width: 38 }
] as const

const CPU_LINE = '0,18 10,14 20,15 30,9 40,11 50,6 60,8'
const MEM_LINE = '0,20 10,19 20,17 30,17 40,14 50,13 60,12'

function ThemePreviewInner({ tokens }: { tokens: ThemeTokens }): React.JSX.Element {
  const style = useMemo(() => previewVars(tokens), [tokens])
  return (
    <div className="ml-theme-preview" style={style} aria-hidden>
      <div className="ml-theme-preview__rail">
        <span className="ml-theme-preview__logo" />
        <span className="ml-theme-preview__nav is-active" />
        <span className="ml-theme-preview__nav" />
        <span className="ml-theme-preview__nav" />
        <span className="ml-theme-preview__nav" />
      </div>
      <div className="ml-theme-preview__main">
        <div className="ml-theme-preview__tabs">
          <span className="ml-theme-preview__tab is-active" />
          <span className="ml-theme-preview__tab" />
          <span className="ml-theme-preview__tab" />
          <span className="ml-theme-preview__button" />
        </div>
        <div className="ml-theme-preview__body">
          <div className="ml-theme-preview__metrics">
            <div className="ml-theme-preview__metric">
              <span className="ml-theme-preview__metric-label" />
              <span className="ml-theme-preview__meter">
                <span style={{ width: '62%', background: 'var(--pv-cpu)' }} />
              </span>
            </div>
            <div className="ml-theme-preview__metric">
              <span className="ml-theme-preview__metric-label" />
              <span className="ml-theme-preview__meter">
                <span style={{ width: '41%', background: 'var(--pv-memory)' }} />
              </span>
            </div>
            <svg className="ml-theme-preview__chart" viewBox="0 0 60 24" preserveAspectRatio="none">
              <line x1="0" y1="12" x2="60" y2="12" stroke="var(--pv-grid)" strokeWidth="0.6" />
              <polyline points={MEM_LINE} fill="none" stroke="var(--pv-memory)" strokeWidth="1.4" />
              <polyline points={CPU_LINE} fill="none" stroke="var(--pv-cpu)" strokeWidth="1.4" />
            </svg>
          </div>
          <div className="ml-theme-preview__table">
            <div className="ml-theme-preview__thead" />
            {ROWS.map((row, i) => (
              <div key={i} className={`ml-theme-preview__row${'selected' in row ? ' is-selected' : ''}`}>
                <span className="ml-theme-preview__cell" style={{ width: `${row.width}%` }} />
                <span className={`ml-theme-preview__badge ml-theme-preview__badge--${row.tone}`}>
                  <i />
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export const ThemePreview = memo(ThemePreviewInner)
