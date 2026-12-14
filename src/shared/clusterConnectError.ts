/**
 * Turns a raw connect failure (node errno codes, TLS errors, exec plugin output, HTTP status) into
 * a message that says what went wrong and what to try. The raw text is kept at the end so nothing
 * is hidden from someone debugging.
 */
export type ClusterConnectErrorKind =
  | 'timeout'
  | 'dns'
  | 'refused'
  | 'unreachable'
  | 'reset'
  | 'tls'
  | 'auth-plugin'
  | 'unauthorized'
  | 'forbidden'
  | 'proxy'
  | 'unknown'

export interface ClassifiedConnectError {
  kind: ClusterConnectErrorKind
  message: string
}

function rawMessage(err: unknown): string {
  if (err instanceof Error) {
    const code = (err as Error & { code?: string }).code
    const cause = (err as Error & { cause?: unknown }).cause
    const causeText = cause instanceof Error ? ` (${cause.message})` : ''
    return `${code && !err.message.includes(code) ? `${code}: ` : ''}${err.message}${causeText}`
  }
  if (err && typeof err === 'object') {
    const body = (err as { body?: unknown }).body
    const code = (err as { code?: unknown }).code
    if (typeof body === 'string') return `HTTP ${String(code ?? '')} ${body}`.trim()
    try {
      return JSON.stringify(err)
    } catch {
      return String(err)
    }
  }
  return String(err)
}

function httpStatus(err: unknown, raw: string): number | null {
  const code = (err as { code?: unknown } | null)?.code
  if (typeof code === 'number' && code >= 100 && code < 600) return code
  const m = /HTTP-Code:\s*(\d{3})|\bstatus(?:Code)?["\s:=]+(\d{3})\b|"code":\s*(\d{3})/i.exec(raw)
  const value = m ? Number(m[1] ?? m[2] ?? m[3]) : NaN
  return Number.isFinite(value) ? value : null
}

export function classifyClusterConnectError(
  err: unknown,
  opts: { server?: string; platform?: string } = {}
): ClassifiedConnectError {
  const raw = rawMessage(err)
  const where = opts.server ? ` (${opts.server})` : ''
  const mac = opts.platform === 'darwin'
  const status = httpStatus(err, raw)

  if (/Authentication plugin|exec authProvider|ExecCredential/i.test(raw)) {
    return { kind: 'auth-plugin', message: raw }
  }
  if (status === 401 || /\bUnauthorized\b/.test(raw)) {
    return {
      kind: 'unauthorized',
      message: `The cluster rejected the credentials${where}. The token or certificate in this kubeconfig may have expired — refresh it (for example log in again with your cloud CLI) and reconnect.\n\n${raw}`
    }
  }
  if (status === 403 || /\bForbidden\b/.test(raw)) {
    return {
      kind: 'forbidden',
      message: `Connected, but this user is not allowed to read the cluster version${where}. Ask for at least read access, or pick a context with more permissions.\n\n${raw}`
    }
  }
  if (/timed out after|ETIMEDOUT|ESOCKETTIMEDOUT|\btimeout\b/i.test(raw)) {
    return {
      kind: 'timeout',
      message: `The cluster API did not answer in time${where}. Check that your VPN is connected and the API server is reachable from this machine.\n\n${raw}`
    }
  }
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(raw)) {
    return {
      kind: 'dns',
      message: `The API server name could not be resolved${where}. Private cluster endpoints usually need the VPN (and its DNS) to be connected.\n\n${raw}`
    }
  }
  if (/ECONNREFUSED/i.test(raw)) {
    return {
      kind: 'refused',
      message: `The API server refused the connection${where}. For local clusters (kind, minikube, Docker Desktop) make sure the cluster is running.\n\n${raw}`
    }
  }
  if (/EHOSTUNREACH|ENETUNREACH|No route to host/i.test(raw)) {
    return {
      kind: 'unreachable',
      message: mac
        ? `macOS blocked the connection to the API server${where}. Open System Settings → Privacy & Security → Local Network and turn MagicLens on, then reconnect. If it is already on, check your VPN.\n\n${raw}`
        : `The API server is not reachable from this machine${where}. Check your VPN or network route.\n\n${raw}`
    }
  }
  if (/tunneling socket|proxy|ECONNRESET.*proxy|407/i.test(raw)) {
    return {
      kind: 'proxy',
      message: `The connection through the HTTP proxy failed${where}. Check HTTPS_PROXY / NO_PROXY in your shell profile, or the proxy-url in the kubeconfig.\n\n${raw}`
    }
  }
  if (/ECONNRESET|socket hang up|EPIPE/i.test(raw)) {
    return {
      kind: 'reset',
      message: `The connection was dropped by the network${where}. This is often a VPN, proxy or firewall closing the connection; try reconnecting.\n\n${raw}`
    }
  }
  if (/certificate|CERT_|self[- ]signed|SSL|TLS|ERR_TLS|unable to verify/i.test(raw)) {
    return {
      kind: 'tls',
      message: `The API server's TLS certificate could not be verified${where}. The certificate-authority data in the kubeconfig may be outdated, or a proxy is intercepting TLS.\n\n${raw}`
    }
  }
  return { kind: 'unknown', message: raw }
}
