/**
 * HTTPS_PROXY / HTTP_PROXY / NO_PROXY resolution with Go `http.ProxyFromEnvironment` semantics,
 * so MagicLens routes cluster traffic the same way kubectl does.
 */

function isIPv4(value: string): boolean {
  const parts = value.split('.')
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)
}

function envValue(env: Record<string, string | undefined>, name: string): string | undefined {
  const v = env[name] ?? env[name.toLowerCase()]
  return v && v.trim() ? v.trim() : undefined
}

function ipInCidr(ip: string, cidr: string): boolean {
  const [range, bitsRaw] = cidr.split('/')
  const bits = Number(bitsRaw)
  if (!range || !Number.isFinite(bits) || !isIPv4(ip) || !isIPv4(range)) return false
  const toInt = (a: string): number => a.split('.').reduce((acc, oct) => (acc << 8) + Number(oct), 0) >>> 0
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
  return (toInt(ip) & mask) === (toInt(range) & mask)
}

/** Exported for tests. */
export function hostBypassesProxy(hostname: string, port: string, noProxy: string | undefined): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  // Go never proxies loopback.
  if (host === 'localhost' || host === '::1' || /^127\./.test(host)) return true
  if (!noProxy) return false
  for (const rawEntry of noProxy.split(/[,\s]+/)) {
    let entry = rawEntry.trim().toLowerCase()
    if (!entry) continue
    if (entry === '*') return true
    if (entry.includes('/')) {
      if (ipInCidr(host, entry)) return true
      continue
    }
    let entryPort: string | null = null
    const portMatch = /^(.+):(\d+)$/.exec(entry)
    if (portMatch && !entry.includes('::')) {
      entry = portMatch[1]
      entryPort = portMatch[2]
    }
    if (entryPort && entryPort !== port) continue
    if (entry.startsWith('*.')) entry = entry.slice(1)
    if (entry.startsWith('.')) {
      if (host.endsWith(entry) || host === entry.slice(1)) return true
      continue
    }
    if (host === entry || host.endsWith(`.${entry}`)) return true
  }
  return false
}

/** Exported for tests. */
export function proxyFromEnvironment(
  server: string,
  env: Record<string, string | undefined>
): string | null {
  let url: URL
  try {
    url = new URL(server)
  } catch {
    return null
  }
  const isHttps = url.protocol === 'https:'
  const proxy = isHttps ? envValue(env, 'HTTPS_PROXY') : envValue(env, 'HTTP_PROXY')
  if (!proxy) return null
  const port = url.port || (isHttps ? '443' : '80')
  if (hostBypassesProxy(url.hostname, port, envValue(env, 'NO_PROXY'))) return null
  return /^[a-z]+:\/\//i.test(proxy) ? proxy : `http://${proxy}`
}
