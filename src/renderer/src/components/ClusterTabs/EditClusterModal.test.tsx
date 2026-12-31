// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StyleProvider, createCache } from '@ant-design/cssinjs'
import { Modal, message } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersistedClusterEntry } from '@shared/types/cluster'
import { mergeClusterSettings } from '@shared/types/clusterSettings'
import i18n from '../../i18n'
import { useClusterStore, type ClusterEntry } from '../../stores/clusterStore'
import { EditClusterModal } from './EditClusterModal'
import {
  CLUSTER_SETTINGS_NAV_GROUPS,
  clusterSettingsNavLabel,
  clusterSettingsRowLabels,
  searchClusterSettings
} from './clusterSettingsNav'

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="yaml" value={value} onChange={(e) => onChange(e.target.value)} />
  )
}))
vi.mock('../Editor/setupMonaco', () => ({ setupMonaco: (): void => {} }))

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
}
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false
  })) as typeof window.matchMedia
}
// jsdom has no pseudo-element styles; antd's scrollbar measurement asks for one.
const computedStyle = window.getComputedStyle.bind(window)
window.getComputedStyle = ((element: Element) => computedStyle(element)) as typeof window.getComputedStyle

type Update = PersistedClusterEntry
const update = vi.fn<(entry: Update) => Promise<{ ok: true }>>(async () => ({ ok: true }))
const onClose = vi.fn()

function cluster(overrides: Partial<ClusterEntry> = {}): ClusterEntry {
  return {
    id: 'c1',
    customName: 'Production',
    contextName: 'prod-eu',
    source: { type: 'raw', yaml: 'old: yaml\n' },
    isFavorite: false,
    status: 'disconnected',
    selectedNamespace: 'ALL',
    selectedResourceKind: null,
    openResourceKinds: [],
    openVirtualPages: [],
    selectedVirtualPage: null,
    resourceFocus: null,
    pendingNavigation: null,
    prometheusUrl: 'https://prometheus.local',
    settings: mergeClusterSettings({
      metrics: { ...mergeClusterSettings().metrics, endpointUrl: 'https://prometheus.local' }
    }),
    ...overrides
  }
}

// Ant Design's style tags go to an element outside the document. In the document they add about
// 150 KB of rules that jsdom matches again on every style lookup after a change, which made this
// file take a minute on CI. Without them a role query also finds what only those rules would hide.
const styleSink = document.createElement('div')

function open(overrides: Partial<ClusterEntry> = {}): void {
  const entry = cluster(overrides)
  useClusterStore.setState({ clusters: [entry] })
  render(
    <StyleProvider cache={createCache()} container={styleSink}>
      <QueryClientProvider client={new QueryClient()}>
        <EditClusterModal cluster={entry} onClose={onClose} />
      </QueryClientProvider>
    </StyleProvider>
  )
}

const saveButton = (): HTMLButtonElement => screen.getByRole('button', { name: 'Save' })
// The drawer's X is also named "Close"; this is the footer button.
const closeButton = (): HTMLElement =>
  screen.getAllByRole('button', { name: 'Close' }).find((button) => button.textContent === 'Close') as HTMLElement
const nameField = (): HTMLInputElement => screen.getByLabelText('Display name')
const rename = (name: string): void => {
  fireEvent.change(nameField(), { target: { value: name } })
}
const openPage = (name: string): void => {
  fireEvent.click(screen.getByRole('tab', { name }))
}

describe('Edit Cluster drawer', () => {
  beforeEach(() => {
    void i18n.changeLanguage('en')
    update.mockReset()
    update.mockResolvedValue({ ok: true })
    onClose.mockReset()
    ;(window as unknown as { api: unknown }).api = {
      clusterStore: { update },
      prometheus: { getStatus: vi.fn(async () => null), discover: vi.fn(async () => null) },
      kubeconfig: { exportContext: vi.fn(async () => ({ ok: true, yaml: 'old: yaml\n' })) }
    }
  })

  afterEach(() => {
    cleanup()
    Modal.destroyAll()
    message.destroy()
  })

  it('enables Save only once something changed', () => {
    open()
    expect(saveButton().disabled).toBe(true)
    expect(screen.queryByText('Unsaved changes')).toBeNull()

    rename('Production EU')
    expect(saveButton().disabled).toBe(false)
    expect(screen.getByText('Unsaved changes')).toBeTruthy()

    rename('Production')
    expect(saveButton().disabled).toBe(true)
  })

  it('refuses an empty name and says so under the field', () => {
    open()
    rename('   ')
    fireEvent.blur(nameField())

    expect(screen.getByRole('alert').textContent).toBe('Enter a display name.')
    expect(nameField().getAttribute('aria-invalid')).toBe('true')
    expect(saveButton().disabled).toBe(true)
  })

  it('closes at once when nothing changed', () => {
    open()
    fireEvent.click(closeButton())
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('asks before Close discards unsaved changes, and keeps them on "Keep editing"', async () => {
    open()
    rename('Production EU')

    fireEvent.click(closeButton())
    expect((await screen.findAllByText('Discard changes to Production?')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Keep editing' })).toBeNull())
    expect(onClose).not.toHaveBeenCalled()
    expect(nameField().value).toBe('Production EU')
  })

  it('sends Esc through the same question and closes on "Discard changes"', async () => {
    open()
    rename('Production EU')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(update).not.toHaveBeenCalled()
  })

  it('saves once, with the edited fields only, and closes', async () => {
    open()
    rename('  Production EU ')
    fireEvent.click(saveButton())

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(update).toHaveBeenCalledTimes(1)
    const sent = update.mock.calls[0][0]
    expect(sent).toMatchObject({ id: 'c1', customName: 'Production EU', contextName: 'prod-eu' })
    // Untouched fields are absent, so the store keeps what it has for them.
    for (const key of ['settings', 'logoUrl', 'prometheusUrl', 'environment', 'lastOpenedAt', 'authFingerprint']) {
      expect(key in sent).toBe(false)
    }
    expect(useClusterStore.getState().clusters[0].customName).toBe('Production EU')
    expect(await screen.findByText('Cluster settings saved')).toBeTruthy()
  })

  it('stays open and reports a failed save', async () => {
    update.mockRejectedValue(new Error('disk full'))
    open()
    rename('Production EU')
    fireEvent.click(saveButton())

    expect(await screen.findByText('Could not save cluster settings: disk full')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    expect(useClusterStore.getState().clusters[0].customName).toBe('Production')
    expect(saveButton().disabled).toBe(false)
  })

  it('does not write the old kubeconfig back after one was saved in the drawer', async () => {
    open()
    openPage('Kubeconfig')
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(await screen.findByLabelText('yaml'), { target: { value: 'new: yaml\n' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save kubeconfig' }))
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    const kubeconfigSave = update.mock.calls[0][0]
    expect(kubeconfigSave.source).toEqual({ type: 'raw', yaml: 'new: yaml\n' })
    expect('authFingerprint' in kubeconfigSave).toBe(true)
    expect('settings' in kubeconfigSave).toBe(false)

    openPage('Appearance')
    rename('Production EU')
    fireEvent.click(saveButton())
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2))
    expect(update.mock.calls[1][0].source).toEqual({ type: 'raw', yaml: 'new: yaml\n' })
  })

  it('clears the Prometheus URL in both places it is stored', async () => {
    open()
    openPage('Metrics')
    fireEvent.change(screen.getByDisplayValue('https://prometheus.local'), { target: { value: ' ' } })
    fireEvent.click(saveButton())

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    const sent = update.mock.calls[0][0]
    expect('prometheusUrl' in sent).toBe(true)
    expect(sent.prometheusUrl).toBeUndefined()
    expect(sent.settings?.metrics.endpointUrl).toBe('')
  })

  it('removes a logo', async () => {
    open({ logoUrl: 'data:image/png;base64,AAAA' })
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }))
    expect(screen.queryByRole('button', { name: 'Remove logo' })).toBeNull()
    fireEvent.click(saveButton())

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    const sent = update.mock.calls[0][0]
    expect('logoUrl' in sent).toBe(true)
    expect(sent.logoUrl).toBeUndefined()
  })

  it('groups the pages under headings', () => {
    open()
    expect(screen.getAllByRole('tablist').map((list) => list.getAttribute('aria-label'))).toEqual([
      'Cluster',
      'Tools',
      'Observability',
      'Advanced'
    ])
    expect(screen.getAllByRole('tab')).toHaveLength(16)
    // One tab stop for the list: the open page.
    expect(screen.getAllByRole('tab').filter((tab) => tab.tabIndex === 0)).toHaveLength(1)
  })

  it('searches row labels without leaving the open page until Enter', () => {
    open()
    const search = screen.getByLabelText('Search settings…')
    fireEvent.change(search, { target: { value: 'toleration' } })

    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeTruthy()
    expect(screen.getAllByRole('tab')).toHaveLength(1)
    expect(screen.getByRole('tab').textContent).toContain('Node Shell')
    expect(screen.getByRole('tab').textContent).toContain('Tolerations (JSON)')

    fireEvent.keyDown(search, { key: 'Enter' })
    expect(screen.getByRole('heading', { name: 'Node Shell' })).toBeTruthy()
    const hit = document.querySelector('[data-search-hit]')
    expect(hit?.textContent).toContain('Tolerations (JSON)')

    // Esc empties the search first and does not reach the drawer.
    fireEvent.keyDown(search, { key: 'Escape' })
    expect((search as HTMLInputElement).value).toBe('')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getAllByRole('tab')).toHaveLength(16)
  })

  it('lists every label a page shows in the search catalogue', () => {
    const base = mergeClusterSettings()
    open({
      logoUrl: 'data:image/png;base64,AAAA',
      backgroundId: 'default-01',
      settings: mergeClusterSettings({
        terminal: { ...base.terminal, workingDirectory: 'custom' },
        metrics: { ...base.metrics, authType: 'basic' }
      })
    })
    const catalogue = clusterSettingsRowLabels(i18n.t)
    for (const id of CLUSTER_SETTINGS_NAV_GROUPS.flatMap((group) => group.items)) {
      openPage(clusterSettingsNavLabel(i18n.t, id))
      const shown = [...document.querySelectorAll('.ml-settings-row__title, .ml-settings-section__title')].map(
        (node) => node.textContent ?? ''
      )
      expect(shown.length, id).toBeGreaterThan(0)
      expect(shown.filter((label) => !catalogue[id].includes(label)), id).toEqual([])
    }
    }, 30_000)
})

describe('searchClusterSettings', () => {
  const sections = [
    { id: 'general' as const, label: 'General', rows: ['Tags', 'Notes'] },
    { id: 'nodeShell' as const, label: 'Node Shell', rows: ['Shell image', 'Image pull policy'] }
  ]

  it('returns null for an empty query', () => {
    expect(searchClusterSettings(sections, '  ')).toBeNull()
  })

  it('matches page names and row labels, case-insensitively', () => {
    expect(searchClusterSettings(sections, 'GENERAL')).toEqual([{ id: 'general', rows: [] }])
    expect(searchClusterSettings(sections, 'image')).toEqual([
      { id: 'nodeShell', rows: ['Shell image', 'Image pull policy'] }
    ])
    expect(searchClusterSettings(sections, 'zzz')).toEqual([])
  })
})
