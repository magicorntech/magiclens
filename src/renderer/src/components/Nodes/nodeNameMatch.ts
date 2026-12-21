const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/

/** Drops an exporter port ("10.0.0.5:9100" → "10.0.0.5"); IPv6 and plain names are left alone. */
function withoutPort(name: string): string {
  const match = /^(.+?):\d+$/.exec(name)
  return match && !match[1].includes(':') ? match[1] : name
}

/**
 * Finds the Kubernetes node a Prometheus label (nodename, node or instance) refers to.
 *
 * Exact first, then the host part of a DNS name, so "worker-1" finds
 * "worker-1.eu-west-1.compute.internal". IP addresses only ever match exactly: their first label
 * ("10") is shared by every node, and matching on it put other nodes' series and disk values on
 * one node (and crashed the fleet charts with "id duplicates").
 */
export function matchNodeName(promName: string, nodeNames: Iterable<string>): string | undefined {
  const names = [...nodeNames]
  const name = withoutPort(promName)
  if (names.includes(name)) return name
  if (IPV4.test(name)) return undefined
  const host = name.split('.')[0]
  return names.find((candidate) => !IPV4.test(candidate) && candidate.split('.')[0] === host)
}
