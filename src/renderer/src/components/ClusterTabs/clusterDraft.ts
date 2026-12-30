import type { ClusterEnvironment, ClusterSettings } from '@shared/types/clusterSettings'
import { mergeClusterSettings } from '@shared/types/clusterSettings'
import type { ClusterEntry } from '../../stores/clusterStore'

/**
 * What the Edit Cluster drawer edits. The Prometheus URL lives in `settings.metrics.endpointUrl`
 * only, so the field has one value to clear.
 */
export interface ClusterDraft {
  customName: string
  logoUrl?: string
  backgroundId?: string
  backgroundCustomUrl?: string
  backgroundPanelOpacity?: number
  settings: ClusterSettings
}

/** The cluster fields a save writes, as they are stored. */
export interface ClusterSavedFields {
  customName: string
  logoUrl?: string
  backgroundId?: string
  backgroundCustomUrl?: string
  backgroundPanelOpacity?: number
  prometheusUrl?: string
  environment?: string
  settings: ClusterSettings
}

const SAVED_KEYS: (keyof ClusterSavedFields)[] = [
  'customName',
  'logoUrl',
  'backgroundId',
  'backgroundCustomUrl',
  'backgroundPanelOpacity',
  'prometheusUrl',
  'environment',
  'settings'
]

const ENVIRONMENTS: ClusterEnvironment[] = ['dev', 'staging', 'prod', 'other']

export function draftFromCluster(cluster: ClusterEntry): ClusterDraft {
  const settings = mergeClusterSettings(cluster.settings)
  // The main process reads `prometheusUrl` first and the metrics setting second: show the one in use.
  const endpointUrl = cluster.prometheusUrl?.trim() || settings.metrics.endpointUrl
  // An organisation sets the environment on the entry, not in the settings.
  const environment = settings.general.environment || (ENVIRONMENTS.find((e) => e === cluster.environment) ?? '')
  return {
    customName: cluster.customName,
    logoUrl: cluster.logoUrl,
    backgroundId: cluster.backgroundId,
    backgroundCustomUrl: cluster.backgroundCustomUrl,
    backgroundPanelOpacity: cluster.backgroundPanelOpacity,
    settings: {
      ...settings,
      general: { ...settings.general, environment },
      metrics: { ...settings.metrics, endpointUrl }
    }
  }
}

export function savedFields(draft: ClusterDraft): ClusterSavedFields {
  const endpointUrl = draft.settings.metrics.endpointUrl.trim()
  const backgroundId = draft.backgroundId || undefined
  return {
    customName: draft.customName.trim(),
    logoUrl: draft.logoUrl || undefined,
    backgroundId,
    backgroundCustomUrl: backgroundId === 'custom' ? draft.backgroundCustomUrl : undefined,
    backgroundPanelOpacity: backgroundId ? draft.backgroundPanelOpacity : undefined,
    prometheusUrl: endpointUrl || undefined,
    environment: draft.settings.general.environment || undefined,
    settings: { ...draft.settings, metrics: { ...draft.settings.metrics, endpointUrl } }
  }
}

/** Structural equality for the JSON-like values a draft holds; a missing key equals `undefined`. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((item, index) => deepEqual(item, b[index]))
  }
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every((key) => deepEqual(left[key], right[key]))
}

/**
 * The fields that differ, each with its new value. A field that was emptied is present with
 * `undefined`, which is how the cluster store is told to clear it; an unchanged field is absent,
 * so a save cannot overwrite what the drawer did not touch.
 */
export function changedFields(before: ClusterSavedFields, after: ClusterSavedFields): Partial<ClusterSavedFields> {
  const changed: Partial<ClusterSavedFields> = {}
  for (const key of SAVED_KEYS) {
    if (!deepEqual(before[key], after[key])) Object.assign(changed, { [key]: after[key] })
  }
  return changed
}
