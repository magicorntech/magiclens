import type {
  V1ClusterRole,
  V1ClusterRoleBinding,
  V1Container,
  V1Ingress,
  V1NetworkPolicy,
  V1Pod,
  V1Service
} from '@kubernetes/client-node'
import type {
  SecurityCheckArea,
  SecurityEntryPoint,
  SecurityFlag,
  SecurityNamespaceCount,
  SecurityReport,
  SecurityScanPhase,
  SecurityScanProgress,
  SecurityScanRequest,
  SecurityScanSeverityLive,
  SecuritySeverity,
  SecuritySkippedCheck,
  SecuritySource,
  SecurityTypeCount,
  SecuritySeverityCount,
  SecurityVector,
  SecurityVulnerability
} from '@shared/types/security'
import { clusterManager } from './clusterManager'

export type SecurityProgressFn = (progress: Omit<SecurityScanProgress, 'clusterId'>) => void

function emptySeverity(): SecurityScanSeverityLive {
  return { critical: 0, high: 0, medium: 0, low: 0 }
}

function tallySeverity(vulns: SecurityVulnerability[]): SecurityScanSeverityLive {
  const s = emptySeverity()
  for (const v of vulns) {
    if (v.severity === 'Critical') s.critical++
    else if (v.severity === 'High') s.high++
    else if (v.severity === 'Medium') s.medium++
    else s.low++
  }
  return s
}

function emit(
  onProgress: SecurityProgressFn | undefined,
  phase: SecurityScanPhase,
  percent: number,
  vulns: SecurityVulnerability[],
  extra?: { detail?: string; resourceCount?: number }
): void {
  if (!onProgress) return
  onProgress({
    phase,
    percent,
    findingsCount: vulns.length,
    severity: tallySeverity(vulns),
    detail: extra?.detail,
    resourceCount: extra?.resourceCount
  })
}

async function tick(ms = 220): Promise<void> {
  await new Promise((r) => setTimeout(r, ms))
}

/** Ensure a phase is visible long enough for the UI. */
async function hold(startedAt: number, minMs: number): Promise<void> {
  const wait = minMs - (Date.now() - startedAt)
  if (wait > 0) await tick(wait)
}

const DANGEROUS_CAPS = new Set([
  'SYS_ADMIN',
  'NET_ADMIN',
  'SYS_PTRACE',
  'SYS_MODULE',
  'DAC_OVERRIDE',
  'DAC_READ_SEARCH',
  'SYS_RAWIO',
  'SYS_TIME',
  'BPF',
  'PERFMON'
])

const SENSITIVE_HOST_PATHS = ['/', '/etc', '/var/run', '/var/lib', '/proc', '/sys', '/root', '/home']

function ageIso(ts?: Date | string | null): string | null {
  if (!ts) return null
  const d = typeof ts === 'string' ? new Date(ts) : ts
  return Number.isFinite(d.getTime()) ? d.toISOString() : null
}

/** Namespaces run by Kubernetes or the provider: findings there are listed but not scored. */
const SYSTEM_NAMESPACES = new Set(['kube-system', 'kube-public', 'kube-node-lease'])

export function isSystemNamespace(ns: string): boolean {
  return SYSTEM_NAMESPACES.has(ns)
}

/**
 * True when the image is pinned to a digest or to a tag other than "latest".
 * A port in the registry host (registry:5000/app) is not a tag.
 */
export function imageIsPinned(image: string): boolean {
  if (!image) return false
  if (image.includes('@')) return true
  const last = image.slice(image.lastIndexOf('/') + 1)
  const colon = last.lastIndexOf(':')
  if (colon < 0) return false
  const tag = last.slice(colon + 1)
  return tag !== '' && tag.toLowerCase() !== 'latest'
}

/**
 * The workload a pod belongs to. Pods of a Deployment are owned by a ReplicaSet named
 * `<deployment>-<pod-template-hash>`; report the Deployment so every rollout counts once.
 */
function workloadMeta(pod: V1Pod): { ns: string; owner: string; kind: string } {
  const ns = pod.metadata?.namespace || 'default'
  const controller = pod.metadata?.ownerReferences?.find((o) => o.controller)
  if (!controller) return { ns, owner: pod.metadata?.name || 'unknown', kind: 'Pod' }
  const hash = pod.metadata?.labels?.['pod-template-hash']
  if (controller.kind === 'ReplicaSet' && hash && controller.name.endsWith(`-${hash}`)) {
    return { ns, owner: controller.name.slice(0, -(hash.length + 1)), kind: 'Deployment' }
  }
  return { ns, owner: controller.name, kind: controller.kind }
}

function pushFinding(
  out: SecurityVulnerability[],
  base: {
    ns: string
    owner: string
    kind: string
    cname?: string
    severity: SecuritySeverity
    title: string
    rule: string
    source: SecuritySource
    policy: SecurityVulnerability['policy']
    description: string
    recommendation: string
    exploitation: string
  }
): void {
  const id = base.cname
    ? `${base.ns}/${base.owner}/${base.cname}/${base.rule}`
    : `${base.ns}/${base.owner}/${base.rule}`
  out.push({
    id,
    severity: base.severity,
    workload: base.owner,
    kind: base.kind,
    title: base.title,
    namespace: base.ns,
    rule: base.rule,
    source: base.source,
    policy: base.policy,
    description: base.description,
    recommendation: base.recommendation,
    exploitation: base.exploitation,
    ...(SYSTEM_NAMESPACES.has(base.ns) ? { system: true } : {})
  })
}

function containerFindings(pod: V1Pod, container: V1Container): SecurityVulnerability[] {
  const { ns, owner, kind } = workloadMeta(pod)
  const cname = container.name
  const sc = container.securityContext || {}
  const out: SecurityVulnerability[] = []

  const add = (
    severity: SecuritySeverity,
    title: string,
    rule: string,
    source: SecuritySource,
    policy: SecurityVulnerability['policy'],
    description: string,
    recommendation: string,
    exploitation: string
  ): void => {
    pushFinding(out, {
      ns,
      owner,
      kind,
      cname,
      severity,
      title,
      rule,
      source,
      policy,
      description,
      recommendation,
      exploitation
    })
  }

  if (sc.privileged === true) {
    add(
      'Critical',
      'Privileged container',
      'SEC-SC-001',
      'securityContext',
      'Privileged',
      `Container '${cname}' runs privileged: true.`,
      'Remove privileged: true; use capabilities instead',
      'Privileged containers can escape to the host'
    )
  }
  if (sc.allowPrivilegeEscalation !== false) {
    add(
      'High',
      'Allows privilege escalation',
      'SEC-SC-002',
      'securityContext',
      'Restricted',
      `Container '${cname}' allows privilege escalation.`,
      'Set allowPrivilegeEscalation: false',
      'Attackers can use setuid/setgid binary to escalate privileges'
    )
  }
  if ((container.ports ?? []).some((p) => p.hostPort != null && p.hostPort > 0)) {
    add(
      'High',
      'Container binds a hostPort',
      'SEC-SC-003',
      'podSpec',
      'Baseline',
      `Container '${cname}' publishes a hostPort.`,
      'Avoid hostPort; use Service / Ingress instead',
      'hostPort pins pods to nodes and widens the host attack surface'
    )
  }
  if (sc.readOnlyRootFilesystem !== true) {
    add(
      'Medium',
      'Writable root filesystem',
      'SEC-SC-004',
      'securityContext',
      'Restricted',
      `Container '${cname}' has a writable root filesystem.`,
      'Set readOnlyRootFilesystem: true',
      'Writable root lets malware persist binaries in the container'
    )
  }
  const runAsNonRoot = sc.runAsNonRoot === true || pod.spec?.securityContext?.runAsNonRoot === true
  const runAsUser = sc.runAsUser ?? pod.spec?.securityContext?.runAsUser
  if (!runAsNonRoot && (runAsUser === undefined || runAsUser === 0)) {
    add(
      'High',
      'Container may run as root',
      'SEC-SC-005',
      'securityContext',
      'Restricted',
      `Container '${cname}' may run as root.`,
      'Set runAsNonRoot: true at pod or container level',
      'Root in container expands blast radius on escape'
    )
  }
  const addedCaps = (sc.capabilities?.add ?? []).map((c) => c.toUpperCase())
  const dangerous = addedCaps.filter((c) => DANGEROUS_CAPS.has(c))
  if (dangerous.length) {
    add(
      'Critical',
      'Dangerous Linux capabilities added',
      'SEC-SC-006',
      'securityContext',
      'Privileged',
      `Container '${cname}' adds capabilities: ${dangerous.join(', ')}.`,
      'Drop ALL capabilities and add only the minimum required set',
      'Capabilities like SYS_ADMIN / NET_ADMIN enable container escape and host takeover'
    )
  }
  const drop = sc.capabilities?.drop ?? []
  if (!drop.map((d) => d.toUpperCase()).includes('ALL')) {
    add(
      'Medium',
      'Does not drop all Linux capabilities',
      'SEC-SC-007',
      'securityContext',
      'Restricted',
      `Container '${cname}' does not drop all Linux capabilities.`,
      "Set securityContext.capabilities.drop: ['ALL']",
      'Default Linux capabilities expose a large attack surface'
    )
  }
  if (addedCaps.includes('NET_RAW') || (!drop.map((d) => d.toUpperCase()).includes('ALL') && !drop.map((d) => d.toUpperCase()).includes('NET_RAW'))) {
    // Only flag NET_RAW retention when ALL is not dropped (already covered by 007) — skip duplicate noise
    // except when NET_RAW is explicitly added
    if (addedCaps.includes('NET_RAW')) {
      add(
        'High',
        'NET_RAW capability granted',
        'SEC-SC-014',
        'securityContext',
        'Baseline',
        `Container '${cname}' adds NET_RAW.`,
        'Remove NET_RAW unless packet crafting is required',
        'NET_RAW enables spoofing and some network-based attacks'
      )
    }
  }
  // The container's own profile wins over the pod's.
  const seccomp = sc.seccompProfile?.type || pod.spec?.securityContext?.seccompProfile?.type
  if (!seccomp) {
    add(
      'Medium',
      'Seccomp profile is not set',
      'SEC-SC-009',
      'securityContext',
      'Restricted',
      `Container '${cname}' has no seccomp profile.`,
      'Set seccompProfile.type: RuntimeDefault',
      'Missing seccomp leaves unused syscalls available'
    )
  } else if (seccomp === 'Unconfined') {
    add(
      'High',
      'Seccomp is disabled (Unconfined)',
      'SEC-SC-015',
      'securityContext',
      'Baseline',
      `Container '${cname}' runs with seccompProfile.type: Unconfined.`,
      'Set seccompProfile.type: RuntimeDefault, or a Localhost profile if the workload needs extra syscalls',
      'Every syscall, including ones used in kernel exploits, stays available to the container'
    )
  }
  const apparmor = sc.appArmorProfile?.type || pod.spec?.securityContext?.appArmorProfile?.type
  if (apparmor === 'Unconfined') {
    add(
      'High',
      'AppArmor profile is unconfined',
      'SEC-SC-013',
      'securityContext',
      'Baseline',
      `Container '${cname}' sets appArmorProfile.type: Unconfined.`,
      'Use the RuntimeDefault AppArmor profile instead of Unconfined',
      'Unconfined AppArmor removes LSM confinement for the workload'
    )
  }
  const image = container.image || ''
  if (!imageIsPinned(image)) {
    add(
      'Low',
      'Mutable / latest image tag',
      'SEC-POD-003',
      'podSpec',
      'Baseline',
      `Container '${cname}' uses image '${image || 'unknown'}' without a digest or immutable tag.`,
      'Pin images to a digest (sha256:…) or an immutable version tag',
      'Floating tags can silently introduce vulnerable or malicious layers'
    )
  }
  const limits = container.resources?.limits
  if (!limits?.cpu || !limits?.memory) {
    add(
      'Low',
      'Missing CPU/memory limits',
      'SEC-POD-001',
      'podSpec',
      'Baseline',
      `Container '${cname}' has no complete resource limits.`,
      'Set resources.limits.cpu and resources.limits.memory',
      'Unlimited containers can starve the node (noisy neighbor / DoS)'
    )
  }
  return out
}

function podFindings(pod: V1Pod): SecurityVulnerability[] {
  const { ns, owner, kind } = workloadMeta(pod)
  const out: SecurityVulnerability[] = []
  const sa = pod.spec?.serviceAccountName || 'default'

  if (sa === 'default') {
    pushFinding(out, {
      ns,
      owner,
      kind,
      severity: 'High',
      title: 'Uses default service account',
      rule: 'SEC-RBAC-008',
      source: 'rbac',
      policy: 'Restricted',
      description: `Workload '${owner}' uses the default service account.`,
      recommendation:
        'Create a dedicated ServiceAccount and set automountServiceAccountToken: false when unused',
      exploitation: 'Default SA often inherits broader cluster permissions'
    })
  }
  if (pod.spec?.automountServiceAccountToken !== false) {
    pushFinding(out, {
      ns,
      owner,
      kind,
      severity: 'Medium',
      title: 'Service account token is mounted',
      rule: 'SEC-RBAC-011',
      source: 'rbac',
      policy: 'Baseline',
      description: `Pod '${pod.metadata?.name}' mounts a service account token.`,
      recommendation: 'Set automountServiceAccountToken: false when the token is unused',
      exploitation: 'Stolen token enables API access from the pod'
    })
  }
  if (pod.spec?.hostNetwork === true) {
    pushFinding(out, {
      ns,
      owner,
      kind,
      severity: 'Critical',
      title: 'Pod uses hostNetwork',
      rule: 'SEC-SC-008',
      source: 'podSpec',
      policy: 'Privileged',
      description: `Pod '${pod.metadata?.name}' sets hostNetwork: true.`,
      recommendation: 'Disable hostNetwork unless the workload must bind host interfaces',
      exploitation: 'hostNetwork bypasses NetworkPolicy and shares the host network stack'
    })
  }
  if (pod.spec?.hostPID === true) {
    pushFinding(out, {
      ns,
      owner,
      kind,
      severity: 'Critical',
      title: 'Pod uses hostPID',
      rule: 'SEC-SC-010',
      source: 'podSpec',
      policy: 'Privileged',
      description: `Pod '${pod.metadata?.name}' sets hostPID: true.`,
      recommendation: 'Disable hostPID; it is rarely required outside node agents',
      exploitation: 'Seeing host PIDs enables process injection and secret scraping'
    })
  }
  if (pod.spec?.hostIPC === true) {
    pushFinding(out, {
      ns,
      owner,
      kind,
      severity: 'High',
      title: 'Pod uses hostIPC',
      rule: 'SEC-SC-011',
      source: 'podSpec',
      policy: 'Privileged',
      description: `Pod '${pod.metadata?.name}' sets hostIPC: true.`,
      recommendation: 'Disable hostIPC unless shared IPC with the host is required',
      exploitation: 'Shared IPC namespaces can leak data across isolation boundaries'
    })
  }
  if (pod.spec?.shareProcessNamespace === true) {
    pushFinding(out, {
      ns,
      owner,
      kind,
      severity: 'Medium',
      title: 'Shared process namespace',
      rule: 'SEC-SC-012',
      source: 'podSpec',
      policy: 'Baseline',
      description: `Pod '${pod.metadata?.name}' shares a process namespace across containers.`,
      recommendation: 'Disable shareProcessNamespace unless sidecars must debug each other',
      exploitation: 'One compromised container can inspect or signal sibling processes'
    })
  }

  // Legacy form: one annotation per container, container.apparmor.security.beta.kubernetes.io/<name>.
  const annotations = pod.metadata?.annotations ?? {}
  const apparmor = Object.entries(annotations).find(
    ([k, v]) => k.startsWith('container.apparmor.security.beta.kubernetes.io/') && /unconfined/i.test(v)
  )?.[1]
  if (apparmor) {
    pushFinding(out, {
      ns,
      owner,
      kind,
      severity: 'High',
      title: 'AppArmor profile is unconfined',
      rule: 'SEC-SC-013',
      source: 'securityContext',
      policy: 'Baseline',
      description: `Pod '${pod.metadata?.name}' sets AppArmor to unconfined.`,
      recommendation: 'Use a runtime/default AppArmor profile instead of unconfined',
      exploitation: 'Unconfined AppArmor removes LSM confinement for the workload'
    })
  }

  for (const vol of pod.spec?.volumes ?? []) {
    if (!vol.hostPath?.path) continue
    const path = vol.hostPath.path
    const lower = path.toLowerCase()
    if (lower.includes('docker.sock') || lower.includes('containerd.sock') || lower.includes('crio.sock')) {
      pushFinding(out, {
        ns,
        owner,
        kind,
        severity: 'Critical',
        title: 'Container runtime socket mounted',
        rule: 'SEC-VOL-001',
        source: 'volumes',
        policy: 'Privileged',
        description: `Pod '${pod.metadata?.name}' mounts runtime socket via hostPath '${path}'.`,
        recommendation: 'Never mount docker/containerd sockets into application pods',
        exploitation: 'Runtime socket access equals root on the node'
      })
      continue
    }
    const sensitive = SENSITIVE_HOST_PATHS.some(
      (p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}\\`)
    )
    if (sensitive) {
      pushFinding(out, {
        ns,
        owner,
        kind,
        severity: 'High',
        title: 'Sensitive hostPath mounted',
        rule: 'SEC-VOL-002',
        source: 'volumes',
        policy: 'Baseline',
        description: `Pod '${pod.metadata?.name}' mounts sensitive hostPath '${path}'.`,
        recommendation: 'Prefer PVC/CSI volumes; avoid mounting host OS paths',
        exploitation: 'Host OS paths can leak credentials or enable escape'
      })
    } else {
      pushFinding(out, {
        ns,
        owner,
        kind,
        severity: 'Medium',
        title: 'HostPath volume mounted',
        rule: 'SEC-VOL-003',
        source: 'volumes',
        policy: 'Baseline',
        description: `Pod '${pod.metadata?.name}' mounts a hostPath volume '${vol.name}' (${path}).`,
        recommendation: 'Prefer PVC or emptyDir instead of hostPath',
        exploitation: 'hostPath can expose sensitive host files'
      })
    }
  }

  for (const c of [...(pod.spec?.containers ?? []), ...(pod.spec?.initContainers ?? [])]) {
    out.push(...containerFindings(pod, c))
  }
  return out
}

function serviceFindings(svc: V1Service): SecurityVulnerability[] {
  const out: SecurityVulnerability[] = []
  const name = svc.metadata?.name || 'unknown'
  const ns = svc.metadata?.namespace || 'default'
  const type = svc.spec?.type

  if (type === 'LoadBalancer') {
    pushFinding(out, {
      ns,
      owner: name,
      kind: 'Service',
      severity: 'Medium',
      title: 'Public LoadBalancer entry point',
      rule: 'SEC-SVC-001',
      source: 'service',
      policy: 'Baseline',
      description: `Service '${name}' is type LoadBalancer.`,
      recommendation: 'Restrict with NetworkPolicy / cloud firewall; prefer Ingress where possible',
      exploitation: 'Internet-facing Service expands the attack surface'
    })
  }
  if (type === 'NodePort') {
    pushFinding(out, {
      ns,
      owner: name,
      kind: 'Service',
      severity: 'Medium',
      title: 'NodePort service exposure',
      rule: 'SEC-SVC-002',
      source: 'service',
      policy: 'Baseline',
      description: `Service '${name}' is type NodePort.`,
      recommendation: 'Prefer ClusterIP + Ingress; lock down node firewalls if NodePort is required',
      exploitation: 'NodePorts are reachable on every node IP and often scanned'
    })
  }
  if ((svc.spec?.externalIPs ?? []).length > 0) {
    pushFinding(out, {
      ns,
      owner: name,
      kind: 'Service',
      severity: 'High',
      title: 'Service uses externalIPs',
      rule: 'SEC-SVC-003',
      source: 'service',
      policy: 'Baseline',
      description: `Service '${name}' sets externalIPs: ${(svc.spec?.externalIPs ?? []).join(', ')}.`,
      recommendation: 'Avoid externalIPs; use LoadBalancer/Ingress with proper controls',
      exploitation: 'Mis-set externalIPs can hijack traffic (CVE-class risk historically)'
    })
  }
  return out
}

function serviceEntryPoint(svc: V1Service): SecurityEntryPoint | null {
  const type = svc.spec?.type
  if (type !== 'LoadBalancer' && type !== 'NodePort') return null
  const ports = (svc.spec?.ports ?? [])
    .map((p) => {
      const name = p.name || String(p.port)
      const target = p.targetPort != null ? String(p.targetPort) : String(p.port)
      const node = p.nodePort ? `:${p.nodePort}` : ''
      return `${p.port}${node}:${name}/${p.protocol || 'TCP'}→${target}`
    })
    .join(', ')
  const ingress = svc.status?.loadBalancer?.ingress ?? []
  const pending = type === 'LoadBalancer' && ingress.length === 0
  const selector = svc.spec?.selector
    ? Object.entries(svc.spec.selector)
        .map(([k, v]) => `${k}=${v}`)
        .join(',')
    : undefined
  return {
    name: svc.metadata?.name || 'unknown',
    namespace: svc.metadata?.namespace || 'default',
    type,
    ports: ports || '—',
    age: ageIso(svc.metadata?.creationTimestamp as Date | undefined),
    status: pending ? 'Pending' : 'Active',
    clusterIP: svc.spec?.clusterIP,
    externalIPs: ingress.map((i) => i.ip || i.hostname).filter(Boolean).join(', ') || undefined,
    selector
  }
}

function networkFindings(
  pods: V1Pod[],
  policies: V1NetworkPolicy[]
): SecurityVulnerability[] {
  const out: SecurityVulnerability[] = []
  const coveredNs = new Set(
    policies.map((p) => p.metadata?.namespace).filter((n): n is string => !!n)
  )
  const podNamespaces = new Set(
    pods.map((p) => p.metadata?.namespace || 'default').filter((n) => !SYSTEM_NAMESPACES.has(n))
  )
  for (const ns of podNamespaces) {
    if (coveredNs.has(ns)) continue
    // One finding per unprotected namespace (not per pod)
    pushFinding(out, {
      ns,
      owner: ns,
      kind: 'Namespace',
      severity: 'Medium',
      title: 'Namespace has no NetworkPolicy',
      rule: 'SEC-NET-001',
      source: 'network',
      policy: 'Baseline',
      description: `Namespace '${ns}' has workloads but no NetworkPolicy objects.`,
      recommendation: 'Add default-deny NetworkPolicies and allow only required traffic',
      exploitation: 'Without NetworkPolicy, any pod can talk to any pod in the cluster CNI'
    })
  }
  return out
}

type RoleRule = NonNullable<V1ClusterRole['rules']>[number]
const lower = (list?: string[]): string[] => (list ?? []).map((v) => v.toLowerCase())

/** Built-in or provider-managed roles: not reported as definitions (bindings to them still are). */
function roleIsPlatform(role: V1ClusterRole): boolean {
  const name = role.metadata?.name || ''
  return (
    name.startsWith('system:') ||
    name.startsWith('eks:') ||
    name === 'cluster-admin' ||
    role.metadata?.labels?.['kubernetes.io/bootstrapping'] === 'rbac-defaults'
  )
}

/** A rule with `*` for API groups, resources and verbs at once: full control of the API. */
function ruleIsFullWildcard(rule: RoleRule): boolean {
  return (
    lower(rule.apiGroups).includes('*') && lower(rule.resources).includes('*') && lower(rule.verbs).includes('*')
  )
}

function ruleHasWildcard(rule: RoleRule): boolean {
  return [rule.apiGroups, rule.resources, rule.verbs].some((list) => lower(list).includes('*'))
}

export function roleIsClusterAdmin(role: V1ClusterRole): boolean {
  if (role.metadata?.name === 'cluster-admin') return true
  return (role.rules ?? []).some(ruleIsFullWildcard)
}

/** Can read Secret contents: get/list/watch on core secrets, not limited to named objects. */
export function roleCanReadSecrets(role: V1ClusterRole): boolean {
  return (role.rules ?? []).some((rule) => {
    const groups = lower(rule.apiGroups)
    const resources = lower(rule.resources)
    const verbs = lower(rule.verbs)
    return (
      (groups.includes('') || groups.includes('*')) &&
      (resources.includes('secrets') || resources.includes('*')) &&
      verbs.some((v) => v === '*' || v === 'get' || v === 'list' || v === 'watch') &&
      (rule.resourceNames ?? []).length === 0
    )
  })
}

/**
 * Only reads public, non-resource endpoints such as /healthz and /version.
 * Kubernetes binds system:public-info-viewer like this to unauthenticated users by default.
 */
function roleIsPublicInfoOnly(role: V1ClusterRole): boolean {
  const rules = role.rules ?? []
  return (
    rules.length > 0 &&
    rules.every(
      (rule) =>
        (rule.resources ?? []).length === 0 &&
        (rule.nonResourceURLs ?? []).length > 0 &&
        lower(rule.verbs).every((v) => v === 'get' || v === 'head')
    )
  )
}

function rbacFindings(
  roles: V1ClusterRole[],
  bindings: V1ClusterRoleBinding[]
): SecurityVulnerability[] {
  const out: SecurityVulnerability[] = []
  const roleByName = new Map(roles.map((r) => [r.metadata?.name || '', r]))

  for (const role of roles) {
    if (roleIsPlatform(role)) continue
    const name = role.metadata?.name || 'unknown'
    const rules = role.rules ?? []
    if (rules.some(ruleIsFullWildcard)) {
      pushFinding(out, {
        ns: 'cluster-scope',
        owner: name,
        kind: 'ClusterRole',
        severity: 'High',
        title: 'ClusterRole grants full wildcard access',
        rule: 'SEC-RBAC-014',
        source: 'rbac',
        policy: 'Restricted',
        description: `ClusterRole '${name}' allows every verb on every resource in every API group.`,
        recommendation: 'Replace the wildcards with the verbs and resources the subject needs',
        exploitation: 'Whoever is bound to it controls the whole cluster'
      })
      continue
    }
    const wild = rules.filter(ruleHasWildcard)
    if (wild.length > 0) {
      const scope = wild
        .map((r) => `${(r.apiGroups ?? []).map((g) => g || 'core').join(',')}: ${(r.resources ?? []).join(',')} [${(r.verbs ?? []).join(',')}]`)
        .join('; ')
      pushFinding(out, {
        ns: 'cluster-scope',
        owner: name,
        kind: 'ClusterRole',
        severity: 'Low',
        title: 'ClusterRole uses scoped wildcards',
        rule: 'SEC-RBAC-018',
        source: 'rbac',
        policy: 'Restricted',
        description: `ClusterRole '${name}' uses wildcards within: ${scope}.`,
        recommendation: 'List the exact verbs and resources so new ones are not granted automatically',
        exploitation: 'New resources or verbs in those groups become available without review'
      })
    }
  }

  for (const binding of bindings) {
    const bName = binding.metadata?.name || 'unknown'
    const roleRef = binding.roleRef?.name || ''
    const role = roleByName.get(roleRef)
    for (const sub of binding.subjects ?? []) {
      const subName = sub.name || 'unknown'
      if (
        (sub.kind === 'User' || sub.kind === 'Group') &&
        (subName === 'system:anonymous' || subName === 'system:unauthenticated') &&
        !(role && roleIsPublicInfoOnly(role))
      ) {
        pushFinding(out, {
          ns: 'cluster-scope',
          owner: bName,
          kind: 'ClusterRoleBinding',
          severity: 'Critical',
          title: 'Anonymous / unauthenticated cluster binding',
          rule: 'SEC-RBAC-015',
          source: 'rbac',
          policy: 'Privileged',
          description: `ClusterRoleBinding '${bName}' binds '${roleRef}' to ${sub.kind}/${subName}.`,
          recommendation: 'Remove anonymous bindings; require authenticated identities',
          exploitation: 'Unauthenticated callers may reach cluster APIs'
        })
      }
      if (sub.kind !== 'ServiceAccount' || !role || roleRef.startsWith('system:')) continue
      const ns = sub.namespace || 'default'
      if (roleIsClusterAdmin(role)) {
        pushFinding(out, {
          ns,
          owner: subName,
          kind: 'ServiceAccount',
          severity: 'Critical',
          title: 'ServiceAccount has cluster-admin class rights',
          rule: 'SEC-RBAC-016',
          source: 'rbac',
          policy: 'Privileged',
          description: `ServiceAccount '${ns}/${subName}' is bound to ClusterRole '${roleRef}' via '${bName}'.`,
          recommendation: 'Scope the SA to a Role with least privilege; avoid cluster-admin',
          exploitation: 'Stolen SA token enables full cluster takeover'
        })
      } else if (roleCanReadSecrets(role)) {
        pushFinding(out, {
          ns,
          owner: subName,
          kind: 'ServiceAccount',
          severity: 'High',
          title: 'ServiceAccount can read Secrets in every namespace',
          rule: 'SEC-RBAC-017',
          source: 'rbac',
          policy: 'Restricted',
          description: `ServiceAccount '${ns}/${subName}' can read Secrets cluster-wide through ClusterRole '${roleRef}' ('${bName}').`,
          recommendation: 'Grant Secret access with a namespaced Role, limited by resourceNames where possible',
          exploitation: 'A stolen token reveals every credential stored in the cluster'
        })
      }
    }
  }
  return out
}

function buildVectors(pods: V1Pod[], services: V1Service[]): SecurityVector[] {
  // Index services by name / DNS-ish tokens so we don't do O(pods × services) includes().
  const byToken = new Map<string, V1Service[]>()
  for (const svc of services) {
    const svcName = svc.metadata?.name
    const svcNs = svc.metadata?.namespace || 'default'
    if (!svcName) continue
    for (const token of [svcName, `${svcName}.${svcNs}`, `${svcName}.${svcNs}.svc`]) {
      const list = byToken.get(token)
      if (list) list.push(svc)
      else byToken.set(token, [svc])
    }
  }

  const vectors: SecurityVector[] = []
  const seen = new Set<string>()

  for (const pod of pods) {
    if (vectors.length >= 80) break
    const { ns, owner: from } = workloadMeta(pod)
    const fromDetail = pod.metadata?.name || from
    const envBlob = [...(pod.spec?.containers ?? []), ...(pod.spec?.initContainers ?? [])]
      .flatMap((c) => c.env ?? [])
      .map((e) => `${e.name}=${e.value || ''}`)
      .join(' ')

    const tokens = new Set<string>()
    for (const part of envBlob.split(/[^A-Za-z0-9._-]+/)) {
      if (part.length >= 2) tokens.add(part)
    }

    for (const token of tokens) {
      if (vectors.length >= 80) break
      const matches = byToken.get(token)
      if (!matches) continue
      for (const svc of matches) {
        const svcNs = svc.metadata?.namespace || 'default'
        const svcName = svc.metadata?.name || ''
        if (!svcName || (svcNs === ns && svcName === from)) continue
        const id = `${ns}/${from}->${svcNs}/${svcName}`
        if (seen.has(id)) continue
        seen.add(id)
        vectors.push({
          id,
          from,
          fromDetail,
          to: svcName,
          toDetail: svcName,
          namespace: ns
        })
        if (vectors.length >= 80) break
      }
    }
  }

  return vectors
}

const SCORE_WEIGHT: Record<SecuritySeverity, number> = { Critical: 25, High: 8, Medium: 2, Low: 1 }
const WORKLOAD_KINDS = new Set(['Pod', 'Deployment', 'ReplicaSet', 'StatefulSet', 'DaemonSet', 'Job', 'CronJob'])

/**
 * Risk score, 0–100, higher is riskier. Findings in platform namespaces are not scored.
 * - Hygiene: severity-weighted findings per workload, on a curve that approaches 100 but never
 *   sticks there, so hardening workloads always lowers it.
 * - Exposure: any Critical finding holds the score at 50 or more, rising with their number.
 * The score is the larger of the two.
 */
export function securityScore(
  vulns: SecurityVulnerability[],
  workloadCount?: number
): number {
  const scored = vulns.filter((v) => !v.system)
  if (scored.length === 0) return 0
  const workloads =
    workloadCount ??
    new Set(scored.filter((v) => WORKLOAD_KINDS.has(v.kind)).map((v) => `${v.namespace}|${v.workload}`)).size
  const weight = scored.reduce((sum, v) => sum + SCORE_WEIGHT[v.severity], 0)
  const hygiene = 100 * (1 - Math.exp(-weight / Math.max(1, workloads) / 25))
  const criticals = scored.filter((v) => v.severity === 'Critical').length
  const exposure = criticals > 0 ? 50 + 50 * (1 - Math.exp(-criticals / 10)) : 0
  return Math.max(1, Math.min(100, Math.round(Math.max(hygiene, exposure))))
}

export function summarizeSecurityFindings(
  vulns: SecurityVulnerability[],
  opts?: { workloadCount?: number }
): {
  score: number
  riskLabel: SecurityReport['riskLabel']
  flags: SecurityFlag[]
  typeCounts: SecurityTypeCount[]
  severityCounts: SecuritySeverityCount[]
  namespaceCounts: SecurityNamespaceCount[]
} {
  const severityCounts: SecuritySeverityCount[] = [
    { level: 'Low', count: vulns.filter((v) => v.severity === 'Low').length },
    { level: 'Medium', count: vulns.filter((v) => v.severity === 'Medium').length },
    { level: 'High', count: vulns.filter((v) => v.severity === 'High').length },
    { level: 'Critical', count: vulns.filter((v) => v.severity === 'Critical').length }
  ]
  const score = securityScore(vulns, opts?.workloadCount)
  const riskLabel: SecurityReport['riskLabel'] =
    score >= 80
      ? 'Critical Risk'
      : score >= 50
        ? 'High Risk'
        : score >= 25
          ? 'Medium Risk'
          : score > 0
            ? 'Low Risk'
            : 'Healthy'

  const sources: SecuritySource[] = [
    'securityContext',
    'service',
    'podSpec',
    'volumes',
    'rbac',
    'network'
  ]
  const typeCounts = sources.map((axis) => ({
    axis,
    count: vulns.filter((v) => v.source === axis).length
  }))

  const nsMap = new Map<string, SecurityNamespaceCount>()
  for (const v of vulns) {
    const row = nsMap.get(v.namespace) ?? {
      namespace: v.namespace,
      low: 0,
      medium: 0,
      high: 0,
      critical: 0
    }
    if (v.severity === 'Low') row.low++
    else if (v.severity === 'Medium') row.medium++
    else if (v.severity === 'High') row.high++
    else row.critical++
    nsMap.set(v.namespace, row)
  }
  const namespaceCounts = [...nsMap.values()].sort(
    (a, b) => b.critical + b.high + b.medium - (a.critical + a.high + a.medium)
  )

  // Attack paths come from scored findings only, like the score.
  const flagDefs: Array<{ id: string; test: (v: SecurityVulnerability) => boolean }> = [
    { id: 'escape-host', test: (v) => v.rule === 'SEC-SC-001' || v.rule === 'SEC-VOL-001' },
    { id: 'host-network', test: (v) => v.rule === 'SEC-SC-008' },
    { id: 'host-pid', test: (v) => v.rule === 'SEC-SC-010' },
    { id: 'token-leak', test: (v) => v.rule === 'SEC-RBAC-011' },
    { id: 'read-secrets', test: (v) => v.rule === 'SEC-RBAC-017' || v.rule === 'SEC-RBAC-016' },
    { id: 'cluster-admin', test: (v) => v.rule === 'SEC-RBAC-016' },
    { id: 'anon-access', test: (v) => v.rule === 'SEC-RBAC-015' },
    { id: 'privilege-escalation', test: (v) => v.rule === 'SEC-SC-002' },
    { id: 'dangerous-caps', test: (v) => v.rule === 'SEC-SC-006' },
    { id: 'external-exposure', test: (v) => v.source === 'service' },
    { id: 'no-network-policy', test: (v) => v.rule === 'SEC-NET-001' },
    { id: 'host-files', test: (v) => v.rule === 'SEC-VOL-002' || v.rule === 'SEC-VOL-003' }
  ]
  const scored = vulns.filter((v) => !v.system)
  const flags = flagDefs.filter((f) => scored.some(f.test)).map(({ id }) => ({ id, label: id }))

  return { score, riskLabel, flags, typeCounts, severityCounts, namespaceCounts }
}

/**
 * Load balancer annotations that serve HTTPS without a spec.tls section: AWS ALB, GKE and
 * Azure Application Gateway terminate TLS with a certificate held by the cloud.
 */
const LB_TLS_ANNOTATIONS = [
  'alb.ingress.kubernetes.io/certificate-arn',
  'ingress.gcp.kubernetes.io/pre-shared-cert',
  'networking.gke.io/pre-shared-cert',
  'networking.gke.io/managed-certificates',
  'appgw.ingress.kubernetes.io/appgw-ssl-certificate'
]

/** HTTPS is configured in the Ingress itself or on its cloud load balancer. */
export function ingressServesTls(ing: V1Ingress): boolean {
  if ((ing.spec?.tls ?? []).length > 0) return true
  const annotations = ing.metadata?.annotations ?? {}
  if (LB_TLS_ANNOTATIONS.some((key) => (annotations[key] ?? '').trim() !== '')) return true
  // ALB listeners such as [{"HTTPS":443}] find their certificate by host name.
  return /https/i.test(annotations['alb.ingress.kubernetes.io/listen-ports'] ?? '')
}

function ingressFindings(ing: V1Ingress): SecurityVulnerability[] {
  const out: SecurityVulnerability[] = []
  if (ingressServesTls(ing)) return out
  const name = ing.metadata?.name || 'unknown'
  pushFinding(out, {
    ns: ing.metadata?.namespace || 'default',
    owner: name,
    kind: 'Ingress',
    severity: 'Medium',
    title: 'Ingress serves plain HTTP (no TLS)',
    rule: 'SEC-ING-001',
    source: 'service',
    policy: 'Baseline',
    description: `Ingress '${name}' has no spec.tls section and no load balancer certificate annotation.`,
    recommendation: 'Add a tls section with a certificate (for example from cert-manager) and redirect HTTP to HTTPS',
    exploitation: 'Credentials and session cookies cross the network unencrypted'
  })
  return out
}

function ingressEntryPoint(ing: V1Ingress): SecurityEntryPoint {
  const tlsHosts = new Set((ing.spec?.tls ?? []).flatMap((t) => t.hosts ?? []))
  const lbTls = (ing.spec?.tls ?? []).length === 0 && ingressServesTls(ing)
  const routes = (ing.spec?.rules ?? []).flatMap((rule) => {
    const host = rule.host || '*'
    const scheme = lbTls || tlsHosts.has(host) ? 'https' : 'http'
    return (rule.http?.paths ?? []).map((p) => {
      const svc = p.backend?.service
      const port = svc?.port?.number ?? svc?.port?.name ?? ''
      return `${scheme}://${host}${p.path || '/'} → ${svc?.name ?? 'backend'}${port !== '' ? `:${port}` : ''}`
    })
  })
  const fallback = ing.spec?.defaultBackend?.service?.name
  if (fallback) routes.push(`default → ${fallback}`)
  const lb = ing.status?.loadBalancer?.ingress ?? []
  return {
    name: ing.metadata?.name || 'unknown',
    namespace: ing.metadata?.namespace || 'default',
    type: 'Ingress',
    ports: routes.join(', ') || '—',
    age: ageIso(ing.metadata?.creationTimestamp as Date | undefined),
    status: lb.length > 0 ? 'Active' : 'Pending',
    externalIPs: lb.map((i) => i.ip || i.hostname).filter(Boolean).join(', ') || undefined
  }
}

/** Deduplicate by rule+workload+namespace (one finding per workload rule). */
function dedupe(vulns: SecurityVulnerability[]): SecurityVulnerability[] {
  const seen = new Set<string>()
  const out: SecurityVulnerability[] = []
  for (const v of vulns) {
    const key = `${v.namespace}|${v.workload}|${v.rule}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(v)
  }
  return out
}

export async function buildSecurityReport(
  clusterId: string,
  input: {
    pods: V1Pod[]
    services: V1Service[]
    policies: V1NetworkPolicy[]
    roles: V1ClusterRole[]
    bindings: V1ClusterRoleBinding[]
    ingresses?: V1Ingress[]
    /** Checks whose objects could not be listed: they are skipped, not reported as clean or missing. */
    skipped?: SecuritySkippedCheck[]
  },
  onProgress?: SecurityProgressFn,
  opts?: { resourcesReady?: boolean }
): Promise<SecurityReport> {
  const { pods, services, policies, roles, bindings } = input
  const ingresses = input.ingresses ?? []
  const skipped = input.skipped ?? []
  const isSkipped = (area: SecurityCheckArea): boolean => skipped.some((s) => s.area === area)
  const vulns: SecurityVulnerability[] = []
  // Demo inventories are built instantly, so their phases are paced for the progress view.
  // A real scan is paced by the API calls themselves and only yields between steps.
  const paced = opts?.resourcesReady !== true
  const pace = async (startedAt: number, minMs: number): Promise<void> => {
    if (paced) await hold(startedAt, minMs)
    else await tick(0)
  }

  if (paced) {
    let t0 = Date.now()
    emit(onProgress, 'starting', 2, vulns)
    await hold(t0, 500)

    t0 = Date.now()
    emit(onProgress, 'fetch-pods', 10, vulns, {
      detail: `${pods.length} pods`,
      resourceCount: pods.length
    })
    await hold(t0, 600)

    t0 = Date.now()
    emit(onProgress, 'fetch-services', 20, vulns, {
      detail: `${services.length} services`,
      resourceCount: services.length
    })
    await hold(t0, 550)

    t0 = Date.now()
    emit(onProgress, 'fetch-network', 30, vulns, {
      detail: `${policies.length} network policies`,
      resourceCount: policies.length
    })
    await hold(t0, 550)

    t0 = Date.now()
    emit(onProgress, 'fetch-rbac', 40, vulns, {
      detail: `${roles.length} roles · ${bindings.length} bindings`,
      resourceCount: roles.length + bindings.length
    })
    await hold(t0, 600)
  }

  emit(onProgress, 'analyze-pods', 48, vulns, { resourceCount: pods.length })
  const batches = Math.min(14, Math.max(8, Math.ceil(Math.max(pods.length, 1) / 2)))
  const batch = Math.max(1, Math.ceil(Math.max(pods.length, 1) / batches))
  for (let i = 0; i < pods.length; i += batch) {
    const slice = pods.slice(i, i + batch)
    vulns.push(...slice.flatMap(podFindings))
    const progressed = Math.min(68, 48 + Math.round(((i + slice.length) / Math.max(pods.length, 1)) * 20))
    emit(onProgress, 'analyze-pods', progressed, vulns, {
      detail: `${Math.min(i + slice.length, pods.length)} / ${pods.length} pods`,
      resourceCount: pods.length
    })
    await (paced ? tick(320) : tick(0))
  }

  let t0 = Date.now()
  emit(onProgress, 'analyze-services', 72, vulns, { resourceCount: services.length + ingresses.length })
  vulns.push(...services.flatMap(serviceFindings))
  if (!isSkipped('ingresses')) vulns.push(...ingresses.flatMap(ingressFindings))
  emit(onProgress, 'analyze-services', 78, vulns, {
    detail: `${services.length} services · ${ingresses.length} ingresses`,
    resourceCount: services.length + ingresses.length
  })
  await pace(t0, 650)

  t0 = Date.now()
  emit(onProgress, 'analyze-network', 82, vulns)
  if (!isSkipped('networkPolicies')) vulns.push(...networkFindings(pods, policies))
  emit(onProgress, 'analyze-network', 86, vulns, {
    detail: `${policies.length} policies`,
    resourceCount: policies.length
  })
  await pace(t0, 600)

  t0 = Date.now()
  emit(onProgress, 'analyze-rbac', 88, vulns)
  if (!isSkipped('rbac')) vulns.push(...rbacFindings(roles, bindings))
  emit(onProgress, 'analyze-rbac', 92, vulns, {
    detail: `${roles.length + bindings.length} RBAC objects`,
    resourceCount: roles.length + bindings.length
  })
  await pace(t0, 650)

  const deduped = dedupe(vulns)
  t0 = Date.now()
  emit(onProgress, 'analyze-vectors', 94, deduped)
  const entryPoints = [
    ...services.map(serviceEntryPoint).filter((e): e is SecurityEntryPoint => !!e),
    ...ingresses.map(ingressEntryPoint)
  ]
  const vectors = buildVectors(pods, services)
  emit(onProgress, 'analyze-vectors', 96, deduped, {
    detail: `${entryPoints.length} entry points · ${vectors.length} vectors`
  })
  await pace(t0, 600)

  t0 = Date.now()
  emit(onProgress, 'summarize', 98, deduped)
  const workloads = new Set(
    pods
      .map(workloadMeta)
      .filter((w) => !SYSTEM_NAMESPACES.has(w.ns))
      .map((w) => `${w.ns}|${w.owner}`)
  ).size
  const finalSummary = summarizeSecurityFindings(deduped, { workloadCount: workloads })
  await pace(t0, 500)
  emit(onProgress, 'done', 100, deduped)

  return {
    clusterId,
    scannedAt: new Date().toISOString(),
    ...finalSummary,
    vulnerabilities: deduped,
    entryPoints,
    vectors,
    coverage: { workloads, skipped }
  }
}

/** Short cause for a failed list call: the HTTP status when there is one. */
function listFailureReason(err: unknown): string {
  const code = (err as { code?: unknown; statusCode?: unknown } | null)?.code ??
    (err as { statusCode?: unknown } | null)?.statusCode
  if (typeof code === 'number' && code >= 100) return `HTTP ${code}`
  const message = err instanceof Error ? err.message : String(err)
  return message.length > 120 ? `${message.slice(0, 117)}…` : message
}

export async function scanSecurity(
  req: SecurityScanRequest,
  onProgress?: SecurityProgressFn
): Promise<SecurityReport> {
  const clients = clusterManager.require(req.clusterId)
  const empty: SecurityVulnerability[] = []
  const skipped: SecuritySkippedCheck[] = []
  const optional = async <T>(area: SecurityCheckArea, list: () => Promise<{ items?: T[] }>): Promise<T[]> => {
    try {
      return (await list()).items ?? []
    } catch (err) {
      if (!skipped.some((s) => s.area === area)) skipped.push({ area, reason: listFailureReason(err) })
      return []
    }
  }

  emit(onProgress, 'starting', 2, empty)

  emit(onProgress, 'fetch-pods', 6, empty)
  const pods = (await clients.core.listPodForAllNamespaces()).items ?? []
  emit(onProgress, 'fetch-pods', 14, empty, {
    detail: `${pods.length} pods`,
    resourceCount: pods.length
  })

  emit(onProgress, 'fetch-services', 16, empty)
  const services = (await clients.core.listServiceForAllNamespaces()).items ?? []
  emit(onProgress, 'fetch-services', 24, empty, {
    detail: `${services.length} services`,
    resourceCount: services.length
  })

  emit(onProgress, 'fetch-network', 26, empty)
  const [policies, ingresses] = await Promise.all([
    optional('networkPolicies', () => clients.networking.listNetworkPolicyForAllNamespaces()),
    optional('ingresses', () => clients.networking.listIngressForAllNamespaces())
  ])
  emit(onProgress, 'fetch-network', 34, empty, {
    detail: `${policies.length} network policies · ${ingresses.length} ingresses`,
    resourceCount: policies.length + ingresses.length
  })

  emit(onProgress, 'fetch-rbac', 36, empty)
  const [roles, bindings] = await Promise.all([
    optional('rbac', () => clients.rbac.listClusterRole()),
    optional('rbac', () => clients.rbac.listClusterRoleBinding())
  ])
  emit(onProgress, 'fetch-rbac', 44, empty, {
    detail: `${roles.length} roles · ${bindings.length} bindings`,
    resourceCount: roles.length + bindings.length
  })

  return buildSecurityReport(
    req.clusterId,
    { pods, services, policies, roles, bindings, ingresses, skipped },
    onProgress,
    { resourcesReady: true }
  )
}
