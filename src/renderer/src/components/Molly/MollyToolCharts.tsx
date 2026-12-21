import { useMemo } from 'react'
import { BarRows, type BarRow } from '../ui/chart/BarRows'
import { useChartTheme, type ChartTheme } from '../ui/chart/chartTheme'
import { useTranslation } from 'react-i18next'
import type { MollyToolResult } from '@shared/types/molly'
import './mollyToolCharts.css'

function shortName(name: string, max = 18): string {
  if (name.length <= max) return name
  return `${name.slice(0, max - 1)}…`
}

function pct(usage: number | undefined | null, cap: number | undefined | null): number | null {
  if (usage == null || cap == null || !(cap > 0)) return null
  return Math.round((usage / cap) * 100)
}

/** Status tone for a usage percentage; the bar keeps its label, so color is not the only cue. */
function tone(p: number, theme: ChartTheme): string {
  if (p >= 85) return theme.status.danger
  if (p >= 70) return theme.status.warning
  return theme.status.success
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : null
}

function asNodes(data: unknown): Array<{
  name: string
  full: string
  cpu: number | null
  mem: number | null
}> {
  const root = asRecord(data)
  const nodes = Array.isArray(root?.nodes) ? root.nodes : null
  if (!nodes) return []
  return nodes
    .map((raw) => {
      const n = asRecord(raw)
      if (!n || typeof n.name !== 'string') return null
      return {
        name: shortName(n.name),
        full: n.name,
        cpu: pct(
          typeof n.cpuUsageCores === 'number' ? n.cpuUsageCores : null,
          typeof n.cpuCapacityCores === 'number' ? n.cpuCapacityCores : null
        ),
        mem: pct(
          typeof n.memoryUsageBytes === 'number' ? n.memoryUsageBytes : null,
          typeof n.memoryCapacityBytes === 'number' ? n.memoryCapacityBytes : null
        )
      }
    })
    .filter(Boolean) as Array<{ name: string; full: string; cpu: number | null; mem: number | null }>
}

function asPods(data: unknown): Array<{ name: string; full: string; cpuMilli: number; memMi: number }> {
  const root = asRecord(data)
  const pods = Array.isArray(root?.pods)
    ? root.pods
    : Array.isArray(data)
      ? data
      : null
  if (!pods) return []
  return pods
    .slice(0, 12)
    .map((raw) => {
      const p = asRecord(raw)
      if (!p || typeof p.name !== 'string') return null
      const cpu = typeof p.cpuUsageCores === 'number' ? p.cpuUsageCores : 0
      const mem = typeof p.memoryUsageBytes === 'number' ? p.memoryUsageBytes : 0
      return {
        name: shortName(p.name, 16),
        full: p.name,
        cpuMilli: Math.round(cpu * 1000),
        memMi: Math.max(0, Math.round(mem / (1024 * 1024)))
      }
    })
    .filter(Boolean) as Array<{ name: string; full: string; cpuMilli: number; memMi: number }>
}

function ClusterHealthBars({ data }: { data: unknown }): React.JSX.Element | null {
  const { t } = useTranslation()
  const theme = useChartTheme()
  const root = asRecord(data)
  if (!root) return null
  const num = (v: unknown): number | null => (typeof v === 'number' ? v : null)
  const cpu = pct(num(root.cpuUsageCores), num(root.cpuCapacityCores))
  const mem = pct(num(root.memoryUsageBytes), num(root.memoryCapacityBytes))
  const ready = num(root.readyNodes)
  const total = num(root.totalNodes)
  const running = num(root.runningPods)
  const pending = num(root.pendingPods)
  const failed = num(root.failedPods)

  const usageRows: BarRow[] = [
    cpu != null ? { label: 'CPU', value: cpu, color: tone(cpu, theme) } : null,
    mem != null ? { label: 'RAM', value: mem, color: tone(mem, theme) } : null
  ].filter((r): r is NonNullable<typeof r> => r != null)

  const podRows: BarRow[] = [
    running != null ? { label: t('molly.charts.running'), value: running, color: theme.status.success } : null,
    pending != null ? { label: t('molly.charts.pending'), value: pending, color: theme.status.pending } : null,
    failed != null ? { label: t('molly.charts.failed'), value: failed, color: theme.status.danger } : null
  ].filter((r): r is NonNullable<typeof r> => r != null)

  if (usageRows.length === 0 && podRows.length === 0 && ready == null) return null

  return (
    <div className="ml-molly-charts">
      {(usageRows.length > 0 || (ready != null && total != null)) && (
        <div className="ml-molly-chart-card">
          <div className="ml-molly-chart-card__title">
            {t('molly.charts.clusterUsage')}
            {ready != null && total != null ? (
              <span className="ml-molly-chart-card__meta">
                {ready}/{total} nodes
              </span>
            ) : null}
          </div>
          {usageRows.length > 0 && (
            <BarRows rows={usageRows} seriesName={t('molly.charts.clusterUsage')} ariaLabel={t('molly.charts.clusterUsage')} max={100} format={(v) => `${v}%`} />
          )}
        </div>
      )}
      {podRows.length > 0 && (
        <div className="ml-molly-chart-card">
          <div className="ml-molly-chart-card__title">{t('molly.charts.pods')}</div>
          <BarRows rows={podRows} seriesName={t('molly.charts.pods')} ariaLabel={t('molly.charts.pods')} orientation="vertical" height={120} />
        </div>
      )}
    </div>
  )
}

function NodeMetricsCharts({ data }: { data: unknown }): React.JSX.Element | null {
  const { t } = useTranslation()
  const rows = useMemo(() => asNodes(data), [data])
  if (rows.length === 0) return null
  const cpuData: BarRow[] = rows.filter((r) => r.cpu != null).map((r) => ({ label: r.name, title: r.full, value: r.cpu! }))
  const memData: BarRow[] = rows.filter((r) => r.mem != null).map((r) => ({ label: r.name, title: r.full, value: r.mem! }))
  const percent = (v: number): string => `${v}%`

  return (
    <div className="ml-molly-charts">
      {cpuData.length > 0 && (
        <div className="ml-molly-chart-card">
          <div className="ml-molly-chart-card__title">{t('molly.charts.nodeCpu')}</div>
          <BarRows rows={cpuData} seriesName="CPU" ariaLabel={t('molly.charts.nodeCpu')} max={100} format={percent} slot={0} />
        </div>
      )}
      {memData.length > 0 && (
        <div className="ml-molly-chart-card">
          <div className="ml-molly-chart-card__title">{t('molly.charts.nodeMem')}</div>
          <BarRows rows={memData} seriesName="RAM" ariaLabel={t('molly.charts.nodeMem')} max={100} format={percent} slot={1} />
        </div>
      )}
    </div>
  )
}

function PodMetricsCharts({ data }: { data: unknown }): React.JSX.Element | null {
  const { t } = useTranslation()
  const rows = useMemo(() => asPods(data), [data])
  if (rows.length === 0) return null

  return (
    <div className="ml-molly-charts">
      <div className="ml-molly-chart-card">
        <div className="ml-molly-chart-card__title">{t('molly.charts.podCpu')}</div>
        <BarRows
          rows={rows.map((r) => ({ label: r.name, title: r.full, value: r.cpuMilli }))}
          seriesName="CPU"
          ariaLabel={t('molly.charts.podCpu')}
          format={(v) => `${v} mCPU`}
          slot={0}
        />
      </div>
      <div className="ml-molly-chart-card">
        <div className="ml-molly-chart-card__title">{t('molly.charts.podMem')}</div>
        <BarRows
          rows={rows.map((r) => ({ label: r.name, title: r.full, value: r.memMi }))}
          seriesName="RAM"
          ariaLabel={t('molly.charts.podMem')}
          format={(v) => `${v} Mi`}
          slot={1}
        />
      </div>
    </div>
  )
}

function ResourceDocument({ data }: { data: unknown }): React.JSX.Element | null {
  const payload = data as {
    kind?: string
    namespace?: string
    total?: number
    rows?: Array<Record<string, string>>
    chart?: Array<{ name: string; value: number }>
    recommendations?: string[]
    document?: string
    logs?: string
  }
  const rows = Array.isArray(payload?.rows) ? payload.rows : []
  const chart = Array.isArray(payload?.chart) ? payload.chart : []
  const recommendations = Array.isArray(payload?.recommendations) ? payload.recommendations : []
  if (rows.length === 0 && chart.length === 0 && recommendations.length === 0 && !payload?.document && !payload?.logs) {
    return null
  }
  const columns = rows.length > 0 ? Object.keys(rows[0]!) : []
  return (
    <div className="ml-molly-charts">
      {chart.length > 0 ? (
        <div className="ml-molly-chart-card">
          <div className="ml-molly-chart-card__title">
            {payload.kind}
            <span className="ml-molly-chart-card__meta">{payload.total ?? rows.length}</span>
          </div>
          <BarRows
            rows={chart.map((c) => ({ label: c.name, value: c.value }))}
            seriesName={payload.kind ?? ''}
            ariaLabel={payload.kind ?? 'chart'}
            orientation={chart.length > 6 ? 'horizontal' : 'vertical'}
            height={chart.length > 6 ? undefined : 160}
          />
        </div>
      ) : null}
      {rows.length > 0 ? (
        <div className="ml-molly-chart-card ml-molly-doc">
          <div className="ml-molly-chart-card__title">
            {payload.kind}
            <span className="ml-molly-chart-card__meta">
              {payload.namespace === 'ALL' ? 'all ns' : payload.namespace} · {payload.total ?? rows.length}
            </span>
          </div>
          <div className="ml-molly-doc__scroll">
            <table className="ml-molly-doc__table">
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={`${row.name}-${idx}`}>
                    {columns.map((col) => (
                      <td key={col}>{row[col] || '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      {recommendations.length > 0 ? (
        <div className="ml-molly-chart-card ml-molly-doc">
          <div className="ml-molly-chart-card__title">Öneri</div>
          <ul className="ml-molly-doc__tips">
            {recommendations.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {payload.logs ? (
        <div className="ml-molly-chart-card ml-molly-doc">
          <div className="ml-molly-chart-card__title">Log</div>
          <pre className="ml-molly-doc__pre">{payload.logs}</pre>
        </div>
      ) : null}
      {payload.document ? (
        <div className="ml-molly-chart-card ml-molly-doc">
          <div className="ml-molly-chart-card__title">Belge</div>
          <pre className="ml-molly-doc__pre">{payload.document}</pre>
        </div>
      ) : null}
    </div>
  )
}

/** Renders charts and resource tables from Molly tool payloads. */
export function MollyToolCharts({ tools }: { tools: MollyToolResult[] }): React.JSX.Element | null {
  const charts = tools
    .filter((t) => t.ok && t.data != null)
    .map((t) => {
      if (t.name === 'getNodeMetrics') return <NodeMetricsCharts key={t.name + t.summary} data={t.data} />
      if (t.name === 'getClusterHealth') return <ClusterHealthBars key={t.name + t.summary} data={t.data} />
      if (t.name === 'getPodMetrics') return <PodMetricsCharts key={t.name + t.summary} data={t.data} />
      if (t.name === 'getPodLogs') return <ResourceDocument key={t.name + t.summary} data={t.data} />
      if (t.name === 'getEvents' && Array.isArray(t.data)) {
        const rows = (t.data as Array<Record<string, unknown>>).map((event) => ({
          name: String(event.name ?? ''),
          namespace: String(event.namespace ?? '—'),
          status: String(event.type ?? ''),
          when: String(event.at ?? ''),
          message: String(event.message ?? '')
        }))
        return (
          <ResourceDocument
            key={t.name + t.summary}
            data={{ kind: 'Events', namespace: 'ALL', total: rows.length, rows }}
          />
        )
      }
      if (
        t.name === 'listResources' ||
        t.name === 'inspectResource' ||
        t.name === 'getUsage' ||
        t.name === 'getSecurity' ||
        t.name === 'startSecurityScan'
      ) {
        return <ResourceDocument key={t.name + t.summary} data={t.data} />
      }
      return null
    })
    .filter(Boolean)

  if (charts.length === 0) return null
  return <div className="ml-molly-line__charts">{charts}</div>
}
