// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../../i18n'
import { WidgetError, type WidgetShell } from '../../Dashboard/Widget'
import { NodeMapWidget, QuickInsightsWidget, TopConsumersWidget, WorkloadCountsWidget } from './NodesWidgets'
import type { NodeUsage } from './useNodeFleet'

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
}

const shell: WidgetShell = { title: 'Widget', spans: [6, 12], minSpan: 6, maxSpan: 12, onResize: () => {}, onHide: () => {} }
const rows: NodeUsage[] = [
  { name: 'node-a', ready: true, roles: 'worker', cpu: 91, memory: 40, cpuCap: 4, memCap: 8, pods: undefined },
  { name: 'node-b', ready: false, roles: '', cpuCap: 4, memCap: 8, pods: undefined }
]

describe('Nodes widgets', () => {
  beforeEach(() => {
    void i18n.changeLanguage('en')
  })
  afterEach(cleanup)

  it('shows a placeholder, not 0, for a count that is loading or failed', () => {
    render(
      <WorkloadCountsWidget
        shell={shell}
        items={[
          { key: 'ns', label: 'Namespaces', value: 0, state: 'loading', onClick: () => {} },
          { key: 'svc', label: 'Services', value: 0, state: 'unavailable', onClick: () => {} },
          { key: 'deploy', label: 'Deployments', value: 0, state: 'ready', onClick: () => {} }
        ]}
      />
    )
    expect(screen.getByRole('button', { name: /Namespaces/ }).textContent).not.toContain('0')
    expect(screen.getByRole('button', { name: /Services/ }).textContent).toContain('Could not be loaded')
    expect(screen.getByRole('button', { name: /Deployments/ }).textContent).toContain('0')
  })

  it('draws the node map as a list of buttons that open nodes', () => {
    const open = vi.fn()
    render(<NodeMapWidget shell={shell} rows={rows} onOpenNode={open} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'node-b: —, Not ready' }))
    expect(open).toHaveBeenCalledWith('node-b')
  })

  it('does not claim "no pods" while the pod list is loading or failed', () => {
    const lists = { cpu: [], memory: [], pods: [], restarts: [] }
    const { rerender } = render(<TopConsumersWidget shell={shell} lists={lists} podsState="unavailable" onOpenNode={() => {}} />)
    fireEvent.click(screen.getByText('Pods'))
    expect(screen.queryByText('No scheduled pods')).toBeNull()
    expect(screen.getByText(/pod list could not be loaded/)).toBeTruthy()
    rerender(<TopConsumersWidget shell={shell} lists={lists} podsState="ready" onOpenNode={() => {}} />)
    expect(screen.getByText('No scheduled pods')).toBeTruthy()
  })

  it('translates insights and only makes the ones with a node clickable', () => {
    render(
      <QuickInsightsWidget
        shell={shell}
        insights={[
          { id: 'restarts', count: 0, tone: 'success' },
          { id: 'notReady', count: 1, names: ['node-b'], tone: 'danger', targetNode: 'node-b' }
        ]}
        onOpenNode={() => {}}
      />
    )
    expect(screen.getByText('No pod has restarted')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Not ready/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Most restarts/ })).toBeNull()
  })

  it('offers Retry on a failed widget', () => {
    const retry = vi.fn()
    render(<WidgetError message="Cluster summary could not be loaded." detail="forbidden" onRetry={retry} />)
    expect(screen.getByText('forbidden')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retry).toHaveBeenCalled()
  })
})
