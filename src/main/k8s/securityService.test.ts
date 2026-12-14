import type {
  V1ClusterRole,
  V1ClusterRoleBinding,
  V1Ingress,
  V1Pod,
  V1PolicyRule
} from '@kubernetes/client-node'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SecurityReport } from '@shared/types/security'

const api = vi.hoisted(() => ({
  pods: [] as unknown[],
  networkPolicies: vi.fn(),
  ingresses: vi.fn(),
  clusterRoles: vi.fn(),
  clusterRoleBindings: vi.fn()
}))

vi.mock('./clusterManager', () => ({
  clusterManager: {
    require: () => ({
      core: {
        listPodForAllNamespaces: async () => ({ items: api.pods }),
        listServiceForAllNamespaces: async () => ({ items: [] })
      },
      networking: {
        listNetworkPolicyForAllNamespaces: api.networkPolicies,
        listIngressForAllNamespaces: api.ingresses
      },
      rbac: {
        listClusterRole: api.clusterRoles,
        listClusterRoleBinding: api.clusterRoleBindings
      }
    })
  }
}))

import { buildSecurityReport, imageIsPinned, scanSecurity, securityScore } from './securityService'

type PodOptions = {
  ns?: string
  image?: string
  container?: Record<string, unknown>
  podSecurity?: Record<string, unknown>
  owner?: { kind: string; name: string }
  labels?: Record<string, string>
}

/** A pod that passes every container and pod check. */
function hardenedPod(name: string, opts: PodOptions = {}): V1Pod {
  return {
    metadata: {
      name,
      namespace: opts.ns ?? 'shop',
      labels: opts.labels,
      ownerReferences: opts.owner
        ? [{ apiVersion: 'apps/v1', kind: opts.owner.kind, name: opts.owner.name, uid: 'u', controller: true }]
        : undefined
    },
    spec: {
      serviceAccountName: 'shop-api',
      automountServiceAccountToken: false,
      securityContext: { runAsNonRoot: true, seccompProfile: { type: 'RuntimeDefault' }, ...opts.podSecurity },
      containers: [
        {
          name: 'app',
          image: opts.image ?? 'ghcr.io/acme/shop:1.4.2',
          resources: { limits: { cpu: '500m', memory: '256Mi' } },
          securityContext: {
            allowPrivilegeEscalation: false,
            readOnlyRootFilesystem: true,
            capabilities: { drop: ['ALL'] },
            ...opts.container
          }
        }
      ]
    }
  } as V1Pod
}

function clusterRole(name: string, rules: V1PolicyRule[]): V1ClusterRole {
  return { metadata: { name }, rules }
}

function binding(
  name: string,
  roleRef: string,
  subject: { kind: string; name: string; namespace?: string }
): V1ClusterRoleBinding {
  return {
    metadata: { name },
    roleRef: { apiGroup: 'rbac.authorization.k8s.io', kind: 'ClusterRole', name: roleRef },
    subjects: [subject]
  } as V1ClusterRoleBinding
}

const covered = { services: [], policies: [{ metadata: { namespace: 'shop' } }], roles: [], bindings: [] }

async function report(input: Partial<Parameters<typeof buildSecurityReport>[1]>): Promise<SecurityReport> {
  return buildSecurityReport('test', { ...covered, pods: [], ...input }, undefined, { resourcesReady: true })
}

const rulesOf = (r: SecurityReport): string[] => r.vulnerabilities.map((v) => v.rule)

describe('security scanner: workload checks', () => {
  it('finds nothing on a hardened pod', async () => {
    const r = await report({ pods: [hardenedPod('api')] })
    expect(r.vulnerabilities).toEqual([])
    expect(r.score).toBe(0)
    expect(r.riskLabel).toBe('Healthy')
  })

  it('flags a missing seccomp profile and an explicitly unconfined one differently', async () => {
    const missing = await report({ pods: [hardenedPod('api', { podSecurity: { seccompProfile: undefined } })] })
    expect(rulesOf(missing)).toEqual(['SEC-SC-009'])

    const unconfined = await report({
      pods: [hardenedPod('api', { container: { seccompProfile: { type: 'Unconfined' } } })]
    })
    expect(rulesOf(unconfined)).toEqual(['SEC-SC-015'])
    expect(unconfined.vulnerabilities[0].severity).toBe('High')
  })

  it('flags AppArmor Unconfined from the securityContext field and the legacy annotation', async () => {
    const field = await report({ pods: [hardenedPod('api', { container: { appArmorProfile: { type: 'Unconfined' } } })] })
    expect(rulesOf(field)).toEqual(['SEC-SC-013'])

    const pod = hardenedPod('api')
    pod.metadata!.annotations = { 'container.apparmor.security.beta.kubernetes.io/app': 'unconfined' }
    expect(rulesOf(await report({ pods: [pod] }))).toEqual(['SEC-SC-013'])
  })

  it('reports a Deployment once, by its own name, across ReplicaSets', async () => {
    const pods = ['7d9f8c6b5', '5c4b3a291'].map((hash, i) =>
      hardenedPod(`checkout-${hash}-x${i}`, {
        owner: { kind: 'ReplicaSet', name: `checkout-${hash}` },
        labels: { 'pod-template-hash': hash },
        container: { privileged: true }
      })
    )
    const r = await report({ pods })
    expect(r.vulnerabilities).toHaveLength(1)
    expect(r.vulnerabilities[0]).toMatchObject({ workload: 'checkout', kind: 'Deployment', rule: 'SEC-SC-001' })
  })
})

describe('security scanner: image tags', () => {
  it.each([
    ['ghcr.io/acme/app:1.2.3', true],
    ['nginx@sha256:abc', true],
    ['registry.local:5000/app:2.0', true],
    ['registry.local:5000/app', false],
    ['nginx', false],
    ['nginx:latest', false],
    ['nginx:LATEST', false]
  ])('%s pinned: %s', (image, pinned) => {
    expect(imageIsPinned(image)).toBe(pinned)
  })
})

describe('security scanner: RBAC', () => {
  it('does not flag the default system:public-info-viewer binding', async () => {
    const role = clusterRole('system:public-info-viewer', [
      { nonResourceURLs: ['/healthz', '/livez', '/readyz', '/version', '/version/'], verbs: ['get'] }
    ])
    const r = await report({
      roles: [role],
      bindings: [binding('system:public-info-viewer', 'system:public-info-viewer', { kind: 'Group', name: 'system:unauthenticated' })]
    })
    expect(r.vulnerabilities).toEqual([])
  })

  it('flags an anonymous binding to a role that touches resources', async () => {
    const role = clusterRole('pod-reader', [{ apiGroups: [''], resources: ['pods'], verbs: ['list'] }])
    const r = await report({
      roles: [role],
      bindings: [binding('anon-pods', 'pod-reader', { kind: 'User', name: 'system:anonymous' })]
    })
    expect(rulesOf(r)).toEqual(['SEC-RBAC-015'])
  })

  it('treats a wildcard scoped to one API group as a low finding, not cluster-admin', async () => {
    const role = clusterRole('monitoring-operator', [
      { apiGroups: ['monitoring.coreos.com'], resources: ['prometheuses', 'alertmanagers'], verbs: ['*'] }
    ])
    const r = await report({
      roles: [role],
      bindings: [binding('monitoring-operator', 'monitoring-operator', { kind: 'ServiceAccount', name: 'op', namespace: 'monitoring' })]
    })
    expect(r.vulnerabilities.map((v) => `${v.rule}:${v.severity}`)).toEqual(['SEC-RBAC-018:Low'])
  })

  it('flags full wildcard roles and the service accounts bound to them', async () => {
    const role = clusterRole('ci-deployer', [{ apiGroups: ['*'], resources: ['*'], verbs: ['*'] }])
    const r = await report({
      roles: [role],
      bindings: [binding('ci', 'ci-deployer', { kind: 'ServiceAccount', name: 'ci', namespace: 'tools' })]
    })
    expect(r.vulnerabilities.map((v) => `${v.rule}:${v.severity}`)).toEqual(['SEC-RBAC-014:High', 'SEC-RBAC-016:Critical'])
    expect(r.flags.map((f) => f.id)).toEqual(expect.arrayContaining(['cluster-admin', 'read-secrets']))
  })

  it('flags a service account that can read every Secret', async () => {
    const role = clusterRole('secret-sync', [{ apiGroups: [''], resources: ['secrets'], verbs: ['get', 'list'] }])
    const r = await report({
      roles: [role],
      bindings: [binding('secret-sync', 'secret-sync', { kind: 'ServiceAccount', name: 'sync', namespace: 'tools' })]
    })
    expect(rulesOf(r)).toEqual(['SEC-RBAC-017'])
    expect(r.flags.map((f) => f.id)).toEqual(['read-secrets'])
  })

  it('does not report the built-in cluster-admin role itself, only who is bound to it', async () => {
    const admin = clusterRole('cluster-admin', [{ apiGroups: ['*'], resources: ['*'], verbs: ['*'] }])
    admin.metadata!.labels = { 'kubernetes.io/bootstrapping': 'rbac-defaults' }
    const r = await report({
      roles: [admin],
      bindings: [binding('velero', 'cluster-admin', { kind: 'ServiceAccount', name: 'velero', namespace: 'velero' })]
    })
    expect(rulesOf(r)).toEqual(['SEC-RBAC-016'])
  })
})

describe('security scanner: platform namespaces', () => {
  it('lists kube-system findings but leaves them out of the score and attack paths', async () => {
    const r = await report({ pods: [hardenedPod('kube-proxy', { ns: 'kube-system', container: { privileged: true } })] })
    expect(r.vulnerabilities).toHaveLength(1)
    expect(r.vulnerabilities[0].system).toBe(true)
    expect(r.score).toBe(0)
    expect(r.flags).toEqual([])
  })
})

describe('security scanner: score', () => {
  it('does not jump to 100 for a handful of critical findings', async () => {
    const pods = Array.from({ length: 4 }, (_, i) => hardenedPod(`p${i}`, { container: { privileged: true } }))
    const r = await report({ pods })
    expect(r.score).toBeGreaterThanOrEqual(50)
    expect(r.score).toBeLessThan(80)
  })

  it('goes down when workloads are hardened', () => {
    const finding = (workload: string, severity: 'Critical' | 'High' | 'Medium' | 'Low') => ({
      id: workload + severity,
      severity,
      workload,
      kind: 'Deployment',
      title: '',
      namespace: 'shop',
      rule: 'SEC-SC-002',
      source: 'securityContext' as const,
      policy: 'Restricted' as const,
      description: '',
      recommendation: '',
      exploitation: ''
    })
    const unhardened = Array.from({ length: 20 }, (_, i) => [finding(`w${i}`, 'High'), finding(`w${i}`, 'High'), finding(`w${i}`, 'Medium')]).flat()
    const half = unhardened.slice(0, 30)
    const before = securityScore(unhardened, 20)
    const after = securityScore(half, 20)
    expect(before).toBeLessThan(100)
    expect(after).toBeLessThan(before)
  })

  it('keeps any critical finding at high risk or above', () => {
    const one = {
      id: 'x',
      severity: 'Critical' as const,
      workload: 'x',
      kind: 'Deployment',
      title: '',
      namespace: 'shop',
      rule: 'SEC-SC-001',
      source: 'securityContext' as const,
      policy: 'Privileged' as const,
      description: '',
      recommendation: '',
      exploitation: ''
    }
    expect(securityScore([one], 500)).toBeGreaterThanOrEqual(50)
  })
})

describe('security scanner: live scan', () => {
  beforeEach(() => {
    api.pods = [hardenedPod('api')]
    api.networkPolicies.mockReset().mockResolvedValue({ items: [{ metadata: { namespace: 'shop' } }] })
    api.ingresses.mockReset().mockResolvedValue({ items: [] })
    api.clusterRoles.mockReset().mockResolvedValue({ items: [] })
    api.clusterRoleBindings.mockReset().mockResolvedValue({ items: [] })
  })

  it('reports forbidden lists as skipped checks instead of clean or missing', async () => {
    const forbidden = Object.assign(new Error('forbidden'), { code: 403 })
    api.networkPolicies.mockRejectedValue(forbidden)
    api.clusterRoleBindings.mockRejectedValue(forbidden)

    const r = await scanSecurity({ clusterId: 'test' })
    expect(rulesOf(r)).not.toContain('SEC-NET-001')
    expect(r.coverage?.skipped).toEqual([
      { area: 'networkPolicies', reason: 'HTTP 403' },
      { area: 'rbac', reason: 'HTTP 403' }
    ])
  })

  it('finishes without padding delays', async () => {
    const started = Date.now()
    const r = await scanSecurity({ clusterId: 'test' })
    expect(Date.now() - started).toBeLessThan(1000)
    expect(r.coverage).toEqual({ workloads: 1, skipped: [] })
  })

  it('lists Ingresses as entry points and flags ones without TLS', async () => {
    const plain: V1Ingress = {
      metadata: { name: 'web', namespace: 'shop' },
      spec: { rules: [{ host: 'shop.example.com', http: { paths: [{ path: '/', pathType: 'Prefix', backend: { service: { name: 'web', port: { number: 80 } } } }] } }] },
      status: { loadBalancer: { ingress: [{ hostname: 'lb.example.com' }] } }
    }
    const secure: V1Ingress = {
      metadata: { name: 'api', namespace: 'shop' },
      spec: {
        tls: [{ hosts: ['api.example.com'], secretName: 'api-tls' }],
        rules: [{ host: 'api.example.com', http: { paths: [{ path: '/v1', pathType: 'Prefix', backend: { service: { name: 'api', port: { number: 8080 } } } }] } }]
      }
    }
    const alb: V1Ingress = {
      metadata: {
        name: 'store',
        namespace: 'shop',
        annotations: { 'alb.ingress.kubernetes.io/certificate-arn': 'arn:aws:acm:eu-west-1:123:certificate/abc' }
      },
      spec: { rules: [{ host: 'store.example.com', http: { paths: [{ path: '/', pathType: 'Prefix', backend: { service: { name: 'store', port: { number: 80 } } } }] } }] }
    }
    api.ingresses.mockResolvedValue({ items: [plain, secure, alb] })

    const r = await scanSecurity({ clusterId: 'test' })
    expect(r.vulnerabilities.map((v) => `${v.rule}:${v.workload}`)).toEqual(['SEC-ING-001:web'])
    expect(r.entryPoints).toEqual([
      expect.objectContaining({ name: 'web', type: 'Ingress', status: 'Active', ports: 'http://shop.example.com/ → web:80' }),
      expect.objectContaining({ name: 'api', type: 'Ingress', status: 'Pending', ports: 'https://api.example.com/v1 → api:8080' }),
      expect.objectContaining({ name: 'store', type: 'Ingress', ports: 'https://store.example.com/ → store:80' })
    ])
  })
})
