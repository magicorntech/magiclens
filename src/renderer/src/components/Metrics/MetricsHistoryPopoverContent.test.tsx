// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MetricsRangeResponse } from '@shared/types/metrics'
import i18n from '../../i18n'
import { MetricsHistoryPopoverContent } from './MetricsHistoryPopoverContent'

const NOTE = '.ml-pod-metric-popover__note'

function show(rangeData: MetricsRangeResponse, metric: 'cpu' | 'memory' = 'cpu', compact = true): HTMLElement {
  return render(
    <MetricsHistoryPopoverContent
      compact={compact}
      title="CPU"
      metric={metric}
      rangeData={rangeData}
      isLoading={false}
      timeRange={{ type: 'preset', preset: '30m' }}
      onTimeRangeChange={() => {}}
      formatValue={String}
      caption={{ name: 'node-1' }}
    />
  ).container
}

// No points: the note does not depend on the chart, and the chart needs a canvas jsdom lacks.
const history = (scope?: MetricsRangeResponse['nodeUsageScope']): MetricsRangeResponse => ({
  historicalAvailable: true,
  prometheusAvailable: true,
  cpu: [],
  memory: [],
  nodeUsageScope: scope
})

describe('usage history popover', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en')
  })
  afterEach(cleanup)

  it('says when a node chart counts only the pods on the node', () => {
    const note = show(history({ cpu: 'pods', memory: 'pods' })).querySelector(NOTE)
    expect(note?.textContent).toBe(i18n.t('metricsCharts.nodeUsagePodsOnly'))
    expect(note?.textContent).toMatch(/Pods on this node only/)
  })

  it('says it in the wide layout too', () => {
    expect(show(history({ cpu: 'pods' }), 'cpu', false).querySelector(NOTE)).not.toBeNull()
  })

  it('goes by the metric on show', () => {
    const scope = { cpu: 'node', memory: 'pods' } as const
    expect(show(history(scope), 'cpu').querySelector(NOTE)).toBeNull()
    cleanup()
    expect(show(history(scope), 'memory').querySelector(NOTE)).not.toBeNull()
  })

  it('adds nothing for the node’s own usage or for a pod’s history', () => {
    expect(show(history({ cpu: 'node', memory: 'node' })).querySelector(NOTE)).toBeNull()
    cleanup()
    expect(show(history()).querySelector(NOTE)).toBeNull()
  })
})
