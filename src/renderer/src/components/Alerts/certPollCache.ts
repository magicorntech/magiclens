import type { TlsCertInfo } from '@shared/types/tlsCerts'

/**
 * How often the alert watcher reads a cluster's certificates again. Expiry is counted in days,
 * while the watcher polls every 30 seconds: reading every Secret on each of those polls was the
 * largest download of an idle window.
 */
export const CERT_POLL_MS = 10 * 60_000

interface CertPollEntry {
  readAt: number
  certs: TlsCertInfo[]
}

export type CertPollCache = Map<string, CertPollEntry>

/**
 * Certificates for one cluster's alert poll: the kept list while it is fresh, otherwise a new
 * read. A failed read (null) gives no certificates, as before, and is not kept, so the next
 * poll reads again.
 */
export async function certsForAlertPoll(
  cache: CertPollCache,
  clusterId: string,
  nowMs: number,
  read: (clusterId: string) => Promise<TlsCertInfo[] | null>
): Promise<TlsCertInfo[]> {
  const kept = cache.get(clusterId)
  if (kept && nowMs - kept.readAt < CERT_POLL_MS) return kept.certs
  const certs = await read(clusterId)
  if (certs == null) {
    cache.delete(clusterId)
    return []
  }
  cache.set(clusterId, { readAt: nowMs, certs })
  return certs
}

/** Forgets clusters that are no longer connected, so a reconnect reads its certificates again. */
export function dropDisconnectedCerts(cache: CertPollCache, connectedIds: Iterable<string>): void {
  const connected = new Set(connectedIds)
  for (const clusterId of [...cache.keys()]) {
    if (!connected.has(clusterId)) cache.delete(clusterId)
  }
}
