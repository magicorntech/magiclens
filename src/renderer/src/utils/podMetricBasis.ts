import { decodeTotal } from '@shared/quantity'

/** Request / limit totals for one metric from a pod row's columns (see resourceRegistry Pods). */
export function podMetricTotals(
  columns: Record<string, string | undefined>,
  metric: 'cpu' | 'memory'
): { request: number | null; limit: number | null } {
  return {
    request: decodeTotal(columns[`${metric}Request`]),
    limit: decodeTotal(columns[`${metric}Limit`])
  }
}

/** The number the usage percentage is drawn against: limit first, then request, else 0. */
export function podMetricBasisValue(columns: Record<string, string | undefined>, metric: 'cpu' | 'memory'): number {
  const { request, limit } = podMetricTotals(columns, metric)
  return limit ?? request ?? 0
}
