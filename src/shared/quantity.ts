/** Kubernetes resource.Quantity helpers used by both main and renderer. */

/**
 * Every suffix resource.Quantity accepts: binary (Ki…Ei), decimal SI (n, u, m, "", k, M…E).
 * `K` is not valid Kubernetes but shows up in hand-written manifests, so it is read as 10^3.
 * `m` is milli — memory can legitimately be written in milli-bytes (VPA, HPA status do it).
 */
const SUFFIX_MULTIPLIER: Record<string, number> = {
  n: 1e-9,
  u: 1e-6,
  m: 1e-3,
  '': 1,
  k: 1e3,
  K: 1e3,
  M: 1e6,
  G: 1e9,
  T: 1e12,
  P: 1e15,
  E: 1e18,
  Ki: 1024,
  Mi: 1024 ** 2,
  Gi: 1024 ** 3,
  Ti: 1024 ** 4,
  Pi: 1024 ** 5,
  Ei: 1024 ** 6
}

const QUANTITY_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([a-zA-Z]{0,2})$/

/** A resource.Quantity in base units (cores for CPU, bytes for memory). 0 when unparsable. */
export function parseQuantity(qty: string | number | undefined | null): number {
  if (qty == null) return 0
  if (typeof qty === 'number') return Number.isFinite(qty) ? qty : 0
  const match = QUANTITY_RE.exec(qty.trim())
  if (!match) return 0
  const multiplier = SUFFIX_MULTIPLIER[match[2]]
  if (multiplier === undefined) return 0
  const value = Number.parseFloat(match[1]) * multiplier
  return Number.isFinite(value) ? value : 0
}

export function parseCpuQuantity(qty: string | undefined): number {
  return parseQuantity(qty)
}

export function parseMemoryQuantity(qty: string | undefined): number {
  return parseQuantity(qty)
}

/** Usage as a percent of request. Null when there is no request to compare. */
export function usagePercent(usage: number, request: number): number | null {
  if (!(request > 0) || !Number.isFinite(usage)) return null
  return Math.round((usage / request) * 1000) / 10
}

// ---------------------------------------------------------------------------------------------
// Pod requests / limits
// ---------------------------------------------------------------------------------------------

interface ContainerLike {
  restartPolicy?: string
  resources?: {
    requests?: Record<string, string | undefined> | null
    limits?: Record<string, string | undefined> | null
  } | null
}

export interface PodSpecLike {
  containers?: ContainerLike[] | null
  initContainers?: ContainerLike[] | null
}

/**
 * Pod-level totals. A value is `null` when at least one running container does not set it — a
 * partial sum would make the usage percentage meaningless (usage covers *all* containers).
 */
export interface PodResourceTotals {
  cpuRequest: number | null
  cpuLimit: number | null
  memoryRequest: number | null
  memoryLimit: number | null
}

/**
 * Containers whose usage metrics-server reports for a running pod: regular containers plus
 * native sidecars (init containers with `restartPolicy: Always`, Kubernetes ≥ 1.29). One-shot init
 * containers have exited and are not part of the live usage.
 */
function runningContainers(spec: PodSpecLike | undefined | null): ContainerLike[] {
  const sidecars = (spec?.initContainers ?? []).filter((c) => c.restartPolicy === 'Always')
  return [...(spec?.containers ?? []), ...sidecars]
}

function sumResource(containers: ContainerLike[], resource: 'cpu' | 'memory', field: 'requests' | 'limits'): number | null {
  if (containers.length === 0) return null
  let total = 0
  for (const c of containers) {
    const limit = c.resources?.limits?.[resource]
    // Kubernetes defaults an unset request to the limit.
    const raw = field === 'limits' ? limit : (c.resources?.requests?.[resource] ?? limit)
    if (raw == null || raw === '') return null
    total += parseQuantity(raw)
  }
  return total
}

export function podResourceTotals(spec: PodSpecLike | undefined | null): PodResourceTotals {
  const containers = runningContainers(spec)
  return {
    cpuRequest: sumResource(containers, 'cpu', 'requests'),
    cpuLimit: sumResource(containers, 'cpu', 'limits'),
    memoryRequest: sumResource(containers, 'memory', 'requests'),
    memoryLimit: sumResource(containers, 'memory', 'limits')
  }
}

/** Encodes an optional total into a table column string ('' = not set on every container). */
export function encodeTotal(value: number | null): string {
  return value == null ? '' : String(value)
}

/** Inverse of encodeTotal; also accepts legacy '0' meaning "no value". */
export function decodeTotal(value: string | undefined): number | null {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

// ---------------------------------------------------------------------------------------------
// What a usage number is compared against
// ---------------------------------------------------------------------------------------------

export type MetricBasisKind = 'limit' | 'request' | 'none'

export interface MetricBasis {
  kind: MetricBasisKind
  basis: number | null
  percent: number | null
}

/**
 * The limit is the real ceiling (CPU is throttled at it, memory is OOM-killed at it), so it is
 * the honest 100%. Without a limit the request is the scheduler's reservation — exceeding it is
 * normal bursting, not a problem. Without either there is nothing to divide by: show usage only.
 */
export function metricBasis(usage: number, totals: { request: number | null; limit: number | null }): MetricBasis {
  if (totals.limit != null && totals.limit > 0) {
    return { kind: 'limit', basis: totals.limit, percent: usagePercent(usage, totals.limit) }
  }
  if (totals.request != null && totals.request > 0) {
    return { kind: 'request', basis: totals.request, percent: usagePercent(usage, totals.request) }
  }
  return { kind: 'none', basis: null, percent: null }
}

/** kubectl-style CPU: millicores below one core ("250m"), cores above ("1.25"). */
export function formatCpuCores(cores: number): string {
  if (!Number.isFinite(cores)) return '—'
  if (Math.abs(cores) < 1) return `${Math.round(cores * 1000)}m`
  const rounded = Math.round(cores * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, '')
}
