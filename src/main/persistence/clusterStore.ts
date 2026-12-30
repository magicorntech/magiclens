import { safeStorage } from 'electron'
import Store from 'electron-store'
import { randomUUID } from 'crypto'
import { existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { clusterDedupeKey, findExistingCluster, pickCanonicalCluster } from '@shared/clusterIdentity'
import type { KubeconfigSource } from '@shared/types/kubeconfig'
import type { PersistedClusterEntry } from '@shared/types/cluster'
import { exportScopedKubeconfigYaml } from '../k8s/kubeconfigExport'
import { authFingerprintForContext, buildKubeConfig } from '../k8s/kubeconfigParser'
import { orgKubeconfigFilePath } from '../k8s/kubeconfigPaths'
import { getSessionScope } from './sessionScope'

type StoredEntry = Omit<PersistedClusterEntry, 'source'> & { encryptedSource: string }

interface LegacyStoredEntry {
  id: string
  displayName?: string
  contextName: string
  source?: KubeconfigSource
  selectedNamespace: string
  selectedResourceKind: PersistedClusterEntry['selectedResourceKind']
}

type RawStoredEntry = StoredEntry | LegacyStoredEntry

interface StoreSchema {
  scopes?: Record<string, RawStoredEntry[]>
  /** @deprecated legacy flat list — migrated to scopes.offline */
  clusters?: RawStoredEntry[]
}

const store = new Store<StoreSchema>({
  name: 'clusters',
  defaults: { scopes: {} }
})

let warnedAboutPlaintext = false

function isEncryptionAvailable(): boolean {
  const available = safeStorage.isEncryptionAvailable()
  if (!available && !warnedAboutPlaintext) {
    warnedAboutPlaintext = true
    console.warn('[magiclens] OS-level encryption is unavailable; kubeconfig sources will be stored in plaintext.')
  }
  return available
}

function encryptSource(source: KubeconfigSource): string {
  const json = JSON.stringify(source)
  if (!isEncryptionAvailable()) return json
  return safeStorage.encryptString(json).toString('base64')
}

function decryptSource(encoded: string): KubeconfigSource {
  if (!isEncryptionAvailable()) return JSON.parse(encoded)
  return JSON.parse(safeStorage.decryptString(Buffer.from(encoded, 'base64')))
}

function isLegacyEntry(raw: RawStoredEntry): raw is LegacyStoredEntry {
  return !('encryptedSource' in raw)
}

function toPersisted(raw: RawStoredEntry): PersistedClusterEntry {
  if (isLegacyEntry(raw)) {
    return {
      id: raw.id,
      customName: raw.displayName ?? raw.contextName,
      contextName: raw.contextName,
      source: raw.source as KubeconfigSource,
      isFavorite: false,
      selectedNamespace: raw.selectedNamespace,
      selectedResourceKind: raw.selectedResourceKind
    }
  }
  const { encryptedSource, ...rest } = raw
  return { ...rest, source: decryptSource(encryptedSource) }
}

function toStored(entry: PersistedClusterEntry): StoredEntry {
  const { source, ...rest } = entry
  return { ...rest, encryptedSource: encryptSource(source) }
}

function migrateLegacyIfNeeded(): void {
  const legacy = store.get('clusters')
  if (!legacy?.length) return
  const scopes = { ...(store.get('scopes') ?? {}) }
  if (!scopes.offline?.length) {
    scopes.offline = legacy
    store.set('scopes', scopes)
  }
  store.delete('clusters' as keyof StoreSchema)
}

function scopeEntries(): RawStoredEntry[] {
  migrateLegacyIfNeeded()
  const scopes = store.get('scopes') ?? {}
  return scopes[getSessionScope()] ?? []
}

function writeScopeEntries(entries: RawStoredEntry[]): void {
  migrateLegacyIfNeeded()
  const scopes = { ...(store.get('scopes') ?? {}) }
  scopes[getSessionScope()] = entries
  store.set('scopes', scopes)
}

export function listClusters(): PersistedClusterEntry[] {
  return scopeEntries().map(toPersisted)
}

function saveCluster(entry: PersistedClusterEntry): void {
  const stored = scopeEntries().filter((c) => c.id !== entry.id)
  stored.push(toStored(entry))
  writeScopeEntries(stored)
}

function enrichIdentity(entry: PersistedClusterEntry): PersistedClusterEntry {
  if (entry.authFingerprint && entry.endpoint) return entry
  try {
    const kc = buildKubeConfig(entry.source, entry.contextName)
    const cluster = kc.getCurrentCluster()
    return {
      ...entry,
      endpoint: entry.endpoint || cluster?.server,
      authFingerprint: entry.authFingerprint || authFingerprintForContext(kc, entry.contextName)
    }
  } catch {
    return entry
  }
}

export function addCluster(
  entry: PersistedClusterEntry,
  options?: { force?: boolean }
): 'added' | 'duplicate' {
  const enriched = enrichIdentity(entry)
  const clusters = listClusters().map(enrichIdentity)
  if (
    !options?.force &&
    findExistingCluster(
      clusters.filter((c) => c.id !== enriched.id),
      enriched,
      enriched.endpoint
    )
  ) {
    return 'duplicate'
  }
  saveCluster(enriched)
  return 'added'
}

/** Collapse duplicate clusters (same identity) into one entry each. */
export function dedupeClusters(): {
  kept: number
  removedIds: string[]
  groupsMerged: number
} {
  const clusters = listClusters().map(enrichIdentity)
  const groups = new Map<string, PersistedClusterEntry[]>()

  for (const entry of clusters) {
    const key = clusterDedupeKey(entry)
    const list = groups.get(key) ?? []
    list.push(entry)
    groups.set(key, list)
  }

  const keptEntries: PersistedClusterEntry[] = []
  const removedIds: string[] = []
  let groupsMerged = 0

  for (const group of groups.values()) {
    if (group.length === 1) {
      keptEntries.push(group[0]!)
      continue
    }
    groupsMerged += 1
    const canonical = pickCanonicalCluster(group)
    const merged: PersistedClusterEntry = {
      ...canonical,
      endpoint: canonical.endpoint || group.find((g) => g.endpoint)?.endpoint,
      authFingerprint: canonical.authFingerprint || group.find((g) => g.authFingerprint)?.authFingerprint,
      isFavorite: group.some((g) => g.isFavorite),
      logoUrl: canonical.logoUrl || group.find((g) => g.logoUrl)?.logoUrl,
      backgroundId: canonical.backgroundId || group.find((g) => g.backgroundId)?.backgroundId,
      backgroundCustomUrl:
        canonical.backgroundCustomUrl || group.find((g) => g.backgroundCustomUrl)?.backgroundCustomUrl,
      prometheusUrl: canonical.prometheusUrl || group.find((g) => g.prometheusUrl)?.prometheusUrl
    }
    keptEntries.push(merged)
    for (const extra of group) {
      if (extra.id !== canonical.id) removedIds.push(extra.id)
    }
  }

  writeScopeEntries(keptEntries.map(toStored))
  return { kept: keptEntries.length, removedIds, groupsMerged }
}

/** An update names the entry and carries only the keys to change. */
export type ClusterEntryUpdate = Partial<PersistedClusterEntry> & Pick<PersistedClusterEntry, 'id'>

type EntryField = Exclude<keyof PersistedClusterEntry, 'id' | 'source'>

/**
 * How an update treats each field. `required` cannot be emptied, `nullable` is required but takes
 * null as a value, `optional` is removed by undefined or null. Typed by the entry's keys, so a
 * field added to PersistedClusterEntry does not compile until it is listed here.
 */
const FIELD_RULES: Record<EntryField, 'required' | 'nullable' | 'optional'> = {
  customName: 'required',
  contextName: 'required',
  isFavorite: 'required',
  selectedNamespace: 'required',
  selectedResourceKind: 'nullable',
  endpoint: 'optional',
  authFingerprint: 'optional',
  logoUrl: 'optional',
  backgroundId: 'optional',
  backgroundCustomUrl: 'optional',
  backgroundPanelOpacity: 'optional',
  prometheusUrl: 'optional',
  lastOpenedAt: 'optional',
  origin: 'optional',
  remoteId: 'optional',
  orgKubeconfigId: 'optional',
  environment: 'optional',
  localKubeconfigPath: 'optional',
  settings: 'optional'
}

/**
 * Callers know only the fields they change (the cluster view its namespace, the star its flag),
 * so an update is merged by key presence: a key that is absent keeps what is stored.
 */
function mergeFields(existing: StoredEntry, update: ClusterEntryUpdate): StoredEntry {
  const merged: Record<string, unknown> = { ...existing }
  for (const field of Object.keys(FIELD_RULES) as EntryField[]) {
    if (!(field in update)) continue
    const value = update[field]
    const rule = FIELD_RULES[field]
    if (value === undefined || (value === null && rule !== 'nullable')) {
      if (rule === 'optional') delete merged[field]
      continue
    }
    merged[field] = value
  }
  return merged as unknown as StoredEntry
}

/** Returns false when no entry has this id: an update never creates one. */
export function updateCluster(update: ClusterEntryUpdate): boolean {
  const entries = scopeEntries()
  const index = entries.findIndex((c) => c.id === update.id)
  if (index === -1) return false
  const raw = entries[index]!
  let base: StoredEntry
  if (isLegacyEntry(raw)) {
    // A legacy entry is rewritten in the current shape, which needs a kubeconfig to encrypt.
    const source = update.source ?? raw.source
    if (!source) return false
    base = toStored({ ...toPersisted(raw), source })
  } else {
    base = raw
  }
  const merged = mergeFields(base, update)
  // The stored ciphertext is rewritten only when a source comes in.
  if (update.source) merged.encryptedSource = encryptSource(update.source)
  const next = [...entries]
  next[index] = merged
  writeScopeEntries(next)
  return true
}

export function removeCluster(id: string): void {
  writeScopeEntries(scopeEntries().filter((c) => c.id !== id))
}

function deleteOrgKubeconfigFile(filePath: string | undefined): void {
  if (!filePath) return
  if (!filePath.includes('/kubeconfigs/')) return
  if (existsSync(filePath)) {
    try {
      unlinkSync(filePath)
    } catch {
      // ignore
    }
  }
}

export function upsertOrgCluster(input: {
  remoteId: string
  orgKubeconfigId: string
  customName: string
  contextName: string
  source?: KubeconfigSource
  yamlContent?: string
  userEmail?: string
  endpoint?: string
  environment?: string
}): PersistedClusterEntry {
  const clusters = listClusters().map(enrichIdentity)
  let source = input.source
  let localKubeconfigPath: string | undefined

  if (input.yamlContent && input.userEmail) {
    const scopedYaml = exportScopedKubeconfigYaml(
      { type: 'raw', yaml: input.yamlContent },
      input.contextName
    )
    localKubeconfigPath = orgKubeconfigFilePath(input.userEmail, input.contextName)
    writeFileSync(localKubeconfigPath, scopedYaml, 'utf-8')
    // Keep raw in encrypted store so connect works even if the on-disk file is missing.
    source = { type: 'raw', yaml: scopedYaml }
  }

  if (!source) throw new Error('upsertOrgCluster requires source or yamlContent+userEmail')

  const draft = enrichIdentity({
    id: randomUUID(),
    customName: input.customName,
    contextName: input.contextName,
    source,
    endpoint: input.endpoint,
    isFavorite: false,
    selectedNamespace: 'ALL',
    selectedResourceKind: null
  })

  const existingOrg = clusters.find((c) => c.origin === 'org' && c.remoteId === input.remoteId)
  const existingLocal = findExistingCluster(
    clusters.filter((c) => c.origin !== 'org'),
    draft,
    draft.endpoint
  )
  const existing = existingOrg ?? existingLocal

  if (
    existing?.localKubeconfigPath &&
    existing.localKubeconfigPath !== localKubeconfigPath
  ) {
    deleteOrgKubeconfigFile(existing.localKubeconfigPath)
  }
  if (existing?.source.type === 'file' && existing.source.filePath !== localKubeconfigPath) {
    deleteOrgKubeconfigFile(existing.source.filePath)
  }

  const entry: PersistedClusterEntry = {
    id: existing?.id ?? draft.id,
    customName: input.customName,
    contextName: input.contextName,
    source,
    endpoint: draft.endpoint ?? existing?.endpoint,
    authFingerprint: draft.authFingerprint ?? existing?.authFingerprint,
    environment: input.environment,
    logoUrl: existing?.logoUrl,
    backgroundId: existing?.backgroundId,
    backgroundCustomUrl: existing?.backgroundCustomUrl,
    backgroundPanelOpacity: existing?.backgroundPanelOpacity,
    prometheusUrl: existing?.prometheusUrl,
    settings: existing?.settings,
    isFavorite: existing?.isFavorite ?? false,
    selectedNamespace: existing?.selectedNamespace ?? 'ALL',
    selectedResourceKind: existing?.selectedResourceKind ?? null,
    lastOpenedAt: existing?.lastOpenedAt,
    origin: 'org',
    remoteId: input.remoteId,
    orgKubeconfigId: input.orgKubeconfigId,
    localKubeconfigPath: localKubeconfigPath ?? existing?.localKubeconfigPath
  }

  saveCluster(entry)
  return entry
}

/**
 * Prune org clusters that are no longer assigned.
 * Only remove stale contexts for kubeconfigs that were successfully re-synced —
 * a failed download must not delete a previously working local file/entry.
 */
export function removeOrgClustersMissing(
  orgKubeconfigIds: Set<string>,
  syncedRemoteIds: Set<string>,
  successfullySyncedOrgIds: Set<string>
): string[] {
  const removed: string[] = []
  const kept: RawStoredEntry[] = []
  for (const raw of scopeEntries()) {
    const entry = toPersisted(raw)
    if (entry.origin !== 'org' || !entry.orgKubeconfigId) {
      kept.push(raw)
      continue
    }

    if (!orgKubeconfigIds.has(entry.orgKubeconfigId)) {
      deleteOrgKubeconfigFile(entry.localKubeconfigPath)
      if (entry.source.type === 'file') deleteOrgKubeconfigFile(entry.source.filePath)
      removed.push(entry.id)
      continue
    }

    if (
      successfullySyncedOrgIds.has(entry.orgKubeconfigId) &&
      entry.remoteId &&
      !syncedRemoteIds.has(entry.remoteId)
    ) {
      deleteOrgKubeconfigFile(entry.localKubeconfigPath)
      if (entry.source.type === 'file') deleteOrgKubeconfigFile(entry.source.filePath)
      removed.push(entry.id)
      continue
    }

    kept.push(raw)
  }
  writeScopeEntries(kept)
  return removed
}
