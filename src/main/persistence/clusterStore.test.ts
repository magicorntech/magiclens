// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersistedClusterEntry } from '@shared/types/cluster'
import { mergeClusterSettings } from '@shared/types/clusterSettings'

/** What electron-store would hold on disk: plain JSON, so `undefined` values drop out. */
const disk = vi.hoisted(() => ({ data: {} as Record<string, unknown> }))

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`enc:${value}`),
    decryptString: (value: Buffer) => value.toString().replace(/^enc:/, '')
  }
}))

vi.mock('electron-store', () => ({
  default: class {
    get(key: string): unknown {
      return disk.data[key]
    }
    set(key: string, value: unknown): void {
      disk.data[key] = JSON.parse(JSON.stringify(value))
    }
    delete(key: string): void {
      delete disk.data[key]
    }
  }
}))

vi.mock('../k8s/kubeconfigExport', () => ({ exportScopedKubeconfigYaml: (): string => '' }))
vi.mock('../k8s/kubeconfigPaths', () => ({ orgKubeconfigFilePath: (): string => '/tmp/none' }))
vi.mock('../k8s/kubeconfigParser', () => ({
  authFingerprintForContext: (): string => 'derived-fingerprint',
  buildKubeConfig: (): never => {
    throw new Error('no kubeconfig in tests')
  }
}))

import { addCluster, listClusters, updateCluster } from './clusterStore'

const settings = mergeClusterSettings({
  nodeShell: { ...mergeClusterSettings().nodeShell, image: 'registry.local/shell:1' },
  integrations: { ...mergeClusterSettings().integrations, grafanaUrl: 'https://grafana.local' }
})

function entry(overrides: Partial<PersistedClusterEntry> = {}): PersistedClusterEntry {
  return {
    id: 'c1',
    customName: 'Production',
    contextName: 'prod-eu',
    source: { type: 'raw', yaml: 'apiVersion: v1\nkind: Config\n' },
    endpoint: 'https://10.0.0.1:6443',
    authFingerprint: 'fp-1',
    logoUrl: 'data:image/png;base64,AAAA',
    prometheusUrl: 'https://prometheus.local',
    isFavorite: false,
    selectedNamespace: 'ALL',
    selectedResourceKind: null,
    lastOpenedAt: '2026-12-01T10:00:00.000Z',
    origin: 'org',
    remoteId: 'kc-1:prod-eu',
    orgKubeconfigId: 'kc-1',
    environment: 'prod',
    localKubeconfigPath: '/home/me/kubeconfigs/me@prod-eu.kubeconfig',
    settings,
    ...overrides
  }
}

/** The update the cluster view sends when the namespace or resource kind changes. */
function selectionUpdate(stored: PersistedClusterEntry): PersistedClusterEntry {
  return {
    id: stored.id,
    customName: stored.customName,
    contextName: stored.contextName,
    source: stored.source,
    isFavorite: stored.isFavorite,
    selectedNamespace: 'payments',
    selectedResourceKind: 'Pods'
  }
}

function storedRows(): Array<Record<string, unknown>> {
  return (disk.data.scopes as Record<string, Array<Record<string, unknown>>>).offline
}

function stored(id = 'c1'): PersistedClusterEntry {
  return listClusters().find((c) => c.id === id) as PersistedClusterEntry
}

describe('updateCluster', () => {
  beforeEach(() => {
    disk.data = { scopes: {} }
    addCluster(entry(), { force: true })
  })

  it('keeps every field an update leaves out', () => {
    updateCluster(selectionUpdate(entry()))

    expect(stored()).toEqual({ ...entry(), selectedNamespace: 'payments', selectedResourceKind: 'Pods' })
  })

  it('clears an optional field passed as undefined or null', () => {
    // structuredClone is what IPC does to the payload: a key set to undefined stays a key.
    updateCluster(
      structuredClone({
        ...selectionUpdate(entry()),
        logoUrl: undefined,
        prometheusUrl: null as unknown as undefined
      })
    )

    const next = stored()
    expect('logoUrl' in next).toBe(false)
    expect('prometheusUrl' in next).toBe(false)
    expect(next.environment).toBe('prod')
  })

  it('does not clear a required field', () => {
    updateCluster({
      id: 'c1',
      customName: undefined,
      contextName: null as unknown as undefined,
      isFavorite: undefined,
      selectedNamespace: undefined,
      selectedResourceKind: undefined
    })

    const next = stored()
    expect(next.customName).toBe('Production')
    expect(next.contextName).toBe('prod-eu')
    expect(next.isFavorite).toBe(false)
    expect(next.selectedNamespace).toBe('ALL')
    expect(next.selectedResourceKind).toBeNull()
  })

  it('stores null as "no resource kind selected"', () => {
    updateCluster({ id: 'c1', selectedResourceKind: 'Pods' })
    updateCluster({ id: 'c1', selectedResourceKind: null })

    expect(stored().selectedResourceKind).toBeNull()
  })

  it('accepts an update with only the changed key', () => {
    updateCluster({ id: 'c1', isFavorite: true })

    expect(stored()).toEqual({ ...entry(), isFavorite: true })
  })

  it('replaces the settings as a whole when they are sent', () => {
    const next = mergeClusterSettings({ general: { tags: ['eu'], environment: 'staging', notes: '' } })
    updateCluster({ id: 'c1', settings: next })

    expect(stored().settings).toEqual(next)
  })

  it('leaves the stored ciphertext alone when no source is sent', () => {
    const before = storedRows()[0].encryptedSource
    updateCluster({ id: 'c1', customName: 'Renamed' })

    expect(storedRows()[0].encryptedSource).toBe(before)
    expect(stored().source).toEqual(entry().source)
  })

  it('encrypts a new source and never writes it in plain text', () => {
    const before = storedRows()[0].encryptedSource
    updateCluster({ id: 'c1', source: { type: 'raw', yaml: 'kind: Config\nusers: []\n' } })

    const row = storedRows()[0]
    expect('source' in row).toBe(false)
    expect(row.encryptedSource).not.toBe(before)
    expect(JSON.stringify(row)).not.toContain('users: []')
    expect(stored().source).toEqual({ type: 'raw', yaml: 'kind: Config\nusers: []\n' })
  })

  it('ignores keys that are not part of a stored entry', () => {
    const before = storedRows()[0].encryptedSource
    updateCluster({
      id: 'c1',
      customName: 'Renamed',
      status: 'connected',
      encryptedSource: 'forged'
    } as unknown as PersistedClusterEntry)

    const row = storedRows()[0]
    expect(row.customName).toBe('Renamed')
    expect('status' in row).toBe(false)
    expect(row.encryptedSource).toBe(before)
  })

  it('keeps the entry at its place in the list', () => {
    addCluster(entry({ id: 'c2', customName: 'Staging', contextName: 'staging' }), { force: true })
    updateCluster({ id: 'c1', isFavorite: true })

    expect(listClusters().map((c) => c.id)).toEqual(['c1', 'c2'])
  })

  it('does not create an entry for an unknown id', () => {
    expect(updateCluster(entry({ id: 'gone' }))).toBe(false)

    expect(listClusters().map((c) => c.id)).toEqual(['c1'])
  })

  it('rewrites a legacy entry in the current shape', () => {
    disk.data = {
      scopes: {
        offline: [
          {
            id: 'old',
            displayName: 'Legacy',
            contextName: 'legacy',
            source: { type: 'file', filePath: '/home/me/.kube/config' },
            selectedNamespace: 'ALL',
            selectedResourceKind: null
          }
        ]
      }
    }

    updateCluster({ id: 'old', selectedNamespace: 'default' })

    const row = storedRows()[0]
    expect('source' in row).toBe(false)
    expect('displayName' in row).toBe(false)
    expect(stored('old')).toEqual({
      id: 'old',
      customName: 'Legacy',
      contextName: 'legacy',
      source: { type: 'file', filePath: '/home/me/.kube/config' },
      isFavorite: false,
      selectedNamespace: 'default',
      selectedResourceKind: null
    })
  })
})
