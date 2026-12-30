import { describe, expect, it, vi } from 'vitest'
import type { ClusterClients } from './clusterManager'
import { listTlsCerts, TLS_SECRET_FIELD_SELECTOR } from './tlsCertService'

function secret(type: string, name: string, data?: Record<string, string>): unknown {
  return { type, metadata: { namespace: 'shop', name }, data }
}

function clientsWith(secrets: unknown[], ingresses: unknown[] = []) {
  const listSecrets = vi.fn<(param?: { fieldSelector?: string }) => Promise<{ items: unknown[] }>>(
    async () => ({ items: secrets })
  )
  const clients = {
    core: { listSecretForAllNamespaces: listSecrets },
    networking: { listIngressForAllNamespaces: async () => ({ items: ingresses }) }
  } as unknown as ClusterClients
  return { clients, listSecrets }
}

describe('TLS certificate scan', () => {
  it('asks the API server to leave out the secret types that hold no certificate', async () => {
    const { clients, listSecrets } = clientsWith([])

    await listTlsCerts(clients)

    expect(listSecrets).toHaveBeenCalledTimes(1)
    expect(listSecrets.mock.calls[0]?.[0]).toEqual({ fieldSelector: TLS_SECRET_FIELD_SELECTOR })
    expect(TLS_SECRET_FIELD_SELECTOR.split(',')).toEqual([
      'type!=helm.sh/release.v1',
      'type!=kubernetes.io/service-account-token',
      'type!=kubernetes.io/dockerconfigjson',
      'type!=kubernetes.io/dockercfg'
    ])
  })

  it('does not narrow the scan to kubernetes.io/tls: a tls.crt in an Opaque secret still counts', async () => {
    expect(TLS_SECRET_FIELD_SELECTOR).not.toContain('type=')
    expect(TLS_SECRET_FIELD_SELECTOR).not.toContain('Opaque')

    const { clients } = clientsWith([
      secret('kubernetes.io/tls', 'web-tls', { 'tls.crt': 'bm90LWEtY2VydA==' }),
      secret('Opaque', 'mesh-ca', { 'tls.crt': 'bm90LWEtY2VydA==' }),
      secret('Opaque', 'api-keys', { token: 'eA==' })
    ])

    const { items } = await listTlsCerts(clients)

    expect(items.map((item) => item.name).sort()).toEqual(['mesh-ca', 'web-tls'])
  })

  it('adds the hosts of the ingresses that use a certificate', async () => {
    const { clients } = clientsWith(
      [secret('kubernetes.io/tls', 'web-tls', { 'tls.crt': 'bm90LWEtY2VydA==' })],
      [
        {
          metadata: { namespace: 'shop', name: 'web' },
          spec: { tls: [{ secretName: 'web-tls', hosts: ['shop.example.test', 'www.shop.example.test'] }] }
        }
      ]
    )

    const { items } = await listTlsCerts(clients)

    expect(items[0]?.ingressHosts).toEqual(['shop.example.test', 'www.shop.example.test'])
  })
})
