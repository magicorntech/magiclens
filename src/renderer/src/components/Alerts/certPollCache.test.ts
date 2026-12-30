import { describe, expect, it, vi } from 'vitest'
import type { TlsCertInfo } from '@shared/types/tlsCerts'
import { CERT_POLL_MS, certsForAlertPoll, dropDisconnectedCerts, type CertPollCache } from './certPollCache'

const ALERT_POLL_MS = 30_000

function cert(name: string): TlsCertInfo {
  return {
    namespace: 'shop',
    name,
    subject: name,
    issuer: 'test-ca',
    hosts: [],
    ingressHosts: [],
    notBefore: null,
    notAfter: null,
    daysRemaining: 5,
    status: 'expiring'
  }
}

describe('certificate reads of the alert poll', () => {
  it('reads a cluster once, then serves the kept list for ten minutes of 30-second polls', async () => {
    const cache: CertPollCache = new Map()
    const read = vi.fn(async () => [cert('web-tls')])

    for (let nowMs = 0; nowMs < CERT_POLL_MS; nowMs += ALERT_POLL_MS) {
      expect(await certsForAlertPoll(cache, 'c1', nowMs, read)).toEqual([cert('web-tls')])
    }
    expect(read).toHaveBeenCalledTimes(1)

    await certsForAlertPoll(cache, 'c1', CERT_POLL_MS, read)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('keeps each cluster on its own clock', async () => {
    const cache: CertPollCache = new Map()
    const read = vi.fn(async (clusterId: string) => [cert(`${clusterId}-tls`)])

    await certsForAlertPoll(cache, 'c1', 0, read)
    const second = await certsForAlertPoll(cache, 'c2', 60_000, read)

    expect(second).toEqual([cert('c2-tls')])
    expect(read.mock.calls.map((call) => call[0])).toEqual(['c1', 'c2'])
  })

  it('does not keep a failed read: the next poll tries again', async () => {
    const cache: CertPollCache = new Map()
    const read = vi
      .fn<(clusterId: string) => Promise<TlsCertInfo[] | null>>()
      .mockResolvedValueOnce([cert('web-tls')])
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce([cert('web-tls')])

    await certsForAlertPoll(cache, 'c1', 0, read)
    expect(await certsForAlertPoll(cache, 'c1', CERT_POLL_MS, read)).toEqual([])
    expect(await certsForAlertPoll(cache, 'c1', CERT_POLL_MS + ALERT_POLL_MS, read)).toEqual([cert('web-tls')])
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('reads again after a cluster was disconnected and came back', async () => {
    const cache: CertPollCache = new Map()
    const read = vi.fn(async () => [cert('web-tls')])

    await certsForAlertPoll(cache, 'c1', 0, read)
    await certsForAlertPoll(cache, 'c2', 0, read)
    dropDisconnectedCerts(cache, ['c2'])

    expect([...cache.keys()]).toEqual(['c2'])
    await certsForAlertPoll(cache, 'c1', ALERT_POLL_MS, read)
    expect(read).toHaveBeenCalledTimes(3)
  })
})
