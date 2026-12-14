import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { delimiter, extname, isAbsolute, join } from 'node:path'
import type { Socket } from 'node:net'
import { IsomorphicFetchHttpLibrary, type KubeConfig, type RequestContext, type User } from '@kubernetes/client-node'
import { HttpProxyAgent, HttpsProxyAgent } from 'hpagent'
import { proxyFromEnvironment } from '@shared/proxyEnv'

/*
 * Why this file exists — @kubernetes/client-node 1.4 vs. kubectl / other Lens builds.
 *
 * 1. Every API request goes through `KubeConfig.createAgent()`, which builds a brand-new
 *    https.Agent each time. No connection is ever reused, so each list/get/poll pays a fresh
 *    TCP + TLS handshake. Behind VPNs, corporate firewalls and cloud load balancers that rate
 *    limit new connections this surfaces as ECONNRESET / ETIMEDOUT / "socket hang up" ("network
 *    error") on some machines, and on every machine it burns CPU on the main process.
 *    kubectl and the Go-based Lens proxy keep a pooled, keep-alive transport instead.
 * 2. HTTPS_PROXY / NO_PROXY from the environment are ignored (only `proxy-url` in the kubeconfig
 *    is honoured). kubectl honours them.
 * 3. The exec credential plugin (aws eks get-token, gke-gcloud-auth-plugin, kubelogin, …) is
 *    spawned once per request until a token is cached, and cached only when the plugin returns
 *    an `expirationTimestamp` (which the spec makes optional). On connect, the dashboard fires
 *    dozens of parallel requests → dozens of parallel plugin processes; plugins without an expiry
 *    run on *every* request. KUBERNETES_EXEC_INFO is never set, and on Windows `.cmd` plugins
 *    (gcloud, az) cannot be spawned at all.
 *
 * `hardenKubeConfig` patches one KubeConfig instance to fix all three without forking the library.
 */

// ---------------------------------------------------------------------------------------------
// Pooled agents
// ---------------------------------------------------------------------------------------------

/**
 * Idle pooled sockets are closed after this. Local tunnels (warden, Teleport, SSM, port-forward)
 * drop idle connections much sooner than cloud load balancers, so stay well under them.
 */
const FREE_SOCKET_TIMEOUT_MS = 15_000
const MAX_CACHED_AGENTS = 64

type AgentLike = http.Agent

/**
 * keep-alive agent that drops idle sockets before a middlebox silently does — reusing a socket the
 * other side already closed is the classic intermittent "socket hang up".
 */
class PooledHttpsAgent extends https.Agent {
  // @types/node types this as void; at runtime Node reads the boolean to decide pooling.
  override keepSocketAlive(socket: Socket): void {
    const keep = (super.keepSocketAlive(socket) as unknown as boolean) !== false
    if (keep) socket.setTimeout(FREE_SOCKET_TIMEOUT_MS)
    return keep as unknown as void
  }

  override reuseSocket(socket: Socket, req: http.ClientRequest): void {
    // Active requests (and long-lived watches) must never inherit the idle timeout.
    socket.setTimeout(0)
    super.reuseSocket(socket, req)
  }
}

class PooledHttpAgent extends http.Agent {
  // @types/node types this as void; at runtime Node reads the boolean to decide pooling.
  override keepSocketAlive(socket: Socket): void {
    const keep = (super.keepSocketAlive(socket) as unknown as boolean) !== false
    if (keep) socket.setTimeout(FREE_SOCKET_TIMEOUT_MS)
    return keep as unknown as void
  }

  override reuseSocket(socket: Socket, req: http.ClientRequest): void {
    socket.setTimeout(0)
    super.reuseSocket(socket, req)
  }
}

const POOL_OPTIONS = {
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxFreeSockets: 16,
  scheduling: 'lifo' as const
}

function fingerprintValue(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (Buffer.isBuffer(value)) return createHash('sha1').update(value).digest('hex')
  if (Array.isArray(value)) return value.map(fingerprintValue).join(',')
  return String(value)
}

function agentCacheKey(server: string, proxy: string | null, options: Record<string, unknown>): string {
  const keys = ['ca', 'cert', 'key', 'pfx', 'passphrase', 'rejectUnauthorized', 'servername']
  return [server, proxy ?? '', ...keys.map((k) => `${k}=${fingerprintValue(options[k])}`)].join('|')
}

// ---------------------------------------------------------------------------------------------
// Transient socket errors
// ---------------------------------------------------------------------------------------------

/*
 * A pooled socket the far side already closed, or a tunnel that resets the first connection
 * while it dials upstream, fails with ECONNRESET / "socket hang up" before any response.
 * kubectl (client-go) retries those for idempotent requests; client-node 1.4 does not, so one
 * stale socket surfaces as a failed table or permission check. Retry them here, only for
 * requests that are safe to repeat.
 */

const RETRY_DELAYS_MS = [150, 500]
const TRANSIENT_CODES = new Set(['ECONNRESET', 'EPIPE', 'ECONNABORTED'])
/** Access reviews are POSTs but read-only: they create nothing and can be repeated. */
const READ_ONLY_POST = /\/apis\/authorization\.k8s\.io\/[^/]+\/(self)?subject(access|rules)reviews/

export function isTransientSocketError(err: unknown): boolean {
  const e = err as { code?: unknown; errno?: unknown; message?: unknown } | null
  const code = e?.code ?? e?.errno
  if (typeof code === 'string' && TRANSIENT_CODES.has(code)) return true
  return /socket hang up/i.test(String(e?.message ?? ''))
}

export function isRetrySafeRequest(method: string, url: string): boolean {
  const m = method.toUpperCase()
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return true
  return m === 'POST' && READ_ONLY_POST.test(url)
}

interface PromiseObservable<T> {
  toPromise(): Promise<T>
}

let transientRetryInstalled = false

/** Patch client-node's HTTP library (shared by every API client) once per process. */
export function installTransientRetry(): void {
  if (transientRetryInstalled) return
  transientRetryInstalled = true
  const proto = IsomorphicFetchHttpLibrary.prototype as unknown as {
    send: (request: RequestContext) => PromiseObservable<unknown>
  }
  const original = proto.send
  if (typeof original !== 'function') return
  proto.send = function send(this: unknown, request: RequestContext) {
    const first = original.call(this, request)
    if (!isRetrySafeRequest(String(request.getHttpMethod()), request.getUrl())) return first
    const run = async (attempt: number, current: PromiseObservable<unknown>): Promise<unknown> => {
      try {
        return await current.toPromise()
      } catch (err) {
        if (attempt >= RETRY_DELAYS_MS.length || !isTransientSocketError(err) || request.getSignal()?.aborted) {
          throw err
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]))
        return run(attempt + 1, original.call(this, request))
      }
    }
    // Same Observable class the library returned, so its callers keep working unchanged.
    const Observable = (first as object).constructor as new (p: Promise<unknown>) => PromiseObservable<unknown>
    return new Observable(run(0, first))
  }
}

// ---------------------------------------------------------------------------------------------
// Exec credential plugin with de-duplication, sane caching and Windows command resolution
// ---------------------------------------------------------------------------------------------

/** Tokens without an expiry are refreshed after this (kubectl keeps them until a 401). */
const NO_EXPIRY_CACHE_MS = 10 * 60 * 1000
/** Refresh a little before the plugin's expiry so in-flight requests do not race it. */
const EXPIRY_SKEW_MS = 60 * 1000
/** Interactive plugins (kubelogin, Teleport, SSO) may open a browser and wait for the user. */
const EXEC_TIMEOUT_MS = 120 * 1000

interface ExecCredential {
  apiVersion?: string
  status?: {
    token?: string
    clientCertificateData?: string
    clientKeyData?: string
    expirationTimestamp?: string
  }
}

interface CachedCredential {
  credential: ExecCredential
  expiresAt: number
}

type ExecConfig = NonNullable<User['exec']>

function execConfigOf(user: User): ExecConfig | null {
  if (user.exec) return user.exec
  const fromProvider = (user.authProvider?.config as { exec?: ExecConfig } | undefined)?.exec
  return fromProvider ?? null
}

/**
 * Windows: Node's spawn only finds `.exe`/`.com` on PATH. gcloud, az and many wrappers ship as
 * `.cmd`/`.bat`, which must run through the shell. Resolve the way Go's exec.LookPath does.
 */
function resolveWindowsCommand(command: string): { file: string; viaShell: boolean } {
  const exts = (process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
  const hasExt = extname(command) !== ''
  const candidatesFor = (base: string): string[] => (hasExt ? [base] : exts.map((ext) => `${base}${ext.toLowerCase()}`))
  const dirs = isAbsolute(command) || command.includes('\\') || command.includes('/')
    ? ['']
    : (process.env.PATH ?? process.env.Path ?? '').split(delimiter).filter(Boolean)
  for (const dir of dirs) {
    for (const candidate of candidatesFor(dir ? join(dir, command) : command)) {
      if (existsSync(candidate)) {
        return { file: candidate, viaShell: /\.(cmd|bat)$/i.test(candidate) }
      }
    }
  }
  return { file: command, viaShell: false }
}

function quoteForCmd(arg: string): string {
  if (arg === '') return '""'
  if (!/[\s"&|<>^()%!]/.test(arg)) return arg
  return `"${arg.replace(/"/g, '""')}"`
}

function describeExecFailure(command: string, err: NodeJS.ErrnoException | Error): Error {
  if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
    return new Error(
      `Authentication plugin "${command}" was not found. MagicLens looked in: ${process.env.PATH ?? '(empty PATH)'}. ` +
        'Install it, or make sure your shell profile adds its folder to PATH, then reconnect.'
    )
  }
  return err
}

export class CachingExecAuth {
  private cache = new Map<string, CachedCredential>()
  private inFlight = new Map<string, Promise<ExecCredential>>()

  isAuthProvider(user: User): boolean {
    if (!user) return false
    if (user.exec) return true
    if (!user.authProvider) return false
    return user.authProvider.name === 'exec' || !!execConfigOf(user)
  }

  /** Drop cached credentials (e.g. after a 401 or a manual reconnect). */
  invalidate(): void {
    this.cache.clear()
  }

  async applyAuthentication(user: User, opts: { headers?: Record<string, string>; cert?: unknown; key?: unknown }): Promise<void> {
    const credential = await this.getCredential(user)
    const status = credential?.status
    if (!status) return
    if (status.clientCertificateData) opts.cert = status.clientCertificateData
    if (status.clientKeyData) opts.key = status.clientKeyData
    if (status.token) {
      opts.headers ??= {}
      opts.headers.Authorization = `Bearer ${status.token}`
    }
  }

  private cacheKey(user: User, exec: ExecConfig): string {
    return `${user.name}|${exec.command}|${(exec.args ?? []).join('\0')}`
  }

  private async getCredential(user: User): Promise<ExecCredential | null> {
    const exec = execConfigOf(user)
    if (!exec) return null
    if (!exec.command) throw new Error('No command was specified for exec authProvider!')
    const key = this.cacheKey(user, exec)

    const cached = this.cache.get(key)
    if (cached && cached.expiresAt > Date.now()) return cached.credential
    if (cached) this.cache.delete(key)

    // One plugin process per user, however many requests are waiting on it.
    const pending = this.inFlight.get(key)
    if (pending) return pending

    const promise = this.runPlugin(exec)
      .then((credential) => {
        const expiry = Date.parse(credential.status?.expirationTimestamp ?? '')
        const expiresAt = Number.isFinite(expiry) ? expiry - EXPIRY_SKEW_MS : Date.now() + NO_EXPIRY_CACHE_MS
        // An already-expired credential is still used for this request but not cached.
        if (expiresAt > Date.now()) this.cache.set(key, { credential, expiresAt })
        return credential
      })
      .finally(() => {
        this.inFlight.delete(key)
      })
    this.inFlight.set(key, promise)
    return promise
  }

  private runPlugin(exec: ExecConfig): Promise<ExecCredential> {
    const env: NodeJS.ProcessEnv = { ...process.env }
    for (const entry of exec.env ?? []) env[entry.name] = entry.value
    // client-go always sets this; plugins speaking client.authentication.k8s.io/v1 may require it.
    env.KUBERNETES_EXEC_INFO = JSON.stringify({
      apiVersion: exec.apiVersion ?? 'client.authentication.k8s.io/v1',
      kind: 'ExecCredential',
      spec: { interactive: false }
    })

    let file = exec.command
    let args = exec.args ?? []
    let shell = false
    if (process.platform === 'win32') {
      const resolved = resolveWindowsCommand(exec.command)
      file = resolved.file
      if (resolved.viaShell) {
        shell = true
        file = quoteForCmd(resolved.file)
        args = args.map(quoteForCmd)
      }
    }

    return new Promise<ExecCredential>((resolve, reject) => {
      let stdout = ''
      let stderr = ''
      let settled = false
      const finish = (fn: () => void): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        fn()
      }
      const child = spawn(file, args, { env, shell, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      const timer = setTimeout(() => {
        child.kill()
        finish(() =>
          reject(
            new Error(
              `Authentication plugin "${exec.command}" did not answer within ${EXEC_TIMEOUT_MS / 1000}s. ` +
                'If it needs a browser login, finish it and reconnect.'
            )
          )
        )
      }, EXEC_TIMEOUT_MS)
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      child.stdout.on('data', (d: string) => (stdout += d))
      child.stderr.on('data', (d: string) => (stderr += d))
      child.on('error', (err) => finish(() => reject(describeExecFailure(exec.command, err))))
      child.on('close', (code) => {
        finish(() => {
          if (code !== 0) {
            const detail = stderr.trim() || `exit code ${code}`
            reject(new Error(`Authentication plugin "${exec.command}" failed: ${detail}`))
            return
          }
          try {
            resolve(JSON.parse(stdout) as ExecCredential)
          } catch {
            reject(new Error(`Authentication plugin "${exec.command}" returned output that is not an ExecCredential.`))
          }
        })
      })
    })
  }
}

// ---------------------------------------------------------------------------------------------
// Patch a KubeConfig instance
// ---------------------------------------------------------------------------------------------

interface KubeConfigInternals {
  authenticators: Array<{ constructor: { name: string } }>
  createAgent: (cluster: { server: string; proxyUrl?: string; skipTLSVerify?: boolean } | null, options: Record<string, unknown>) => AgentLike
}

export interface HardenedKubeConfig {
  execAuth: CachingExecAuth
  /** Close pooled sockets (call on disconnect). */
  destroy: () => void
}

const hardened = new WeakMap<KubeConfig, HardenedKubeConfig>()

export function hardenKubeConfig(kc: KubeConfig): HardenedKubeConfig {
  const existing = hardened.get(kc)
  if (existing) return existing
  installTransientRetry()

  const internals = kc as unknown as KubeConfigInternals
  const execAuth = new CachingExecAuth()
  // These are private in client-node 1.4. If a future major renames them, fall back to the
  // library's behaviour instead of breaking every connection.
  if (!Array.isArray(internals.authenticators) || typeof internals.createAgent !== 'function') {
    console.warn('[kubeTransport] client-node internals changed; transport hardening disabled')
    const noop: HardenedKubeConfig = { execAuth, destroy: () => undefined }
    hardened.set(kc, noop)
    return noop
  }
  const idx = internals.authenticators.findIndex((a) => a.constructor.name === 'ExecAuth')
  if (idx >= 0) internals.authenticators[idx] = execAuth as unknown as KubeConfigInternals['authenticators'][number]
  else internals.authenticators.push(execAuth as unknown as KubeConfigInternals['authenticators'][number])

  const agents = new Map<string, AgentLike>()
  const originalCreateAgent = internals.createAgent.bind(kc)

  internals.createAgent = (cluster, agentOptions) => {
    if (!cluster?.server) return originalCreateAgent(cluster, agentOptions)
    // SOCKS stays on the library path (rare; it manages its own sockets).
    if (cluster.proxyUrl?.startsWith('socks')) return originalCreateAgent(cluster, agentOptions)
    const isHttp = cluster.server.startsWith('http:')
    if (isHttp && !cluster.skipTLSVerify) return originalCreateAgent(cluster, agentOptions)

    const proxy = cluster.proxyUrl || proxyFromEnvironment(cluster.server, process.env)
    const key = agentCacheKey(cluster.server, proxy, agentOptions)
    const hit = agents.get(key)
    if (hit) return hit

    const options = { ...agentOptions, ...POOL_OPTIONS }
    let agent: AgentLike
    if (proxy) {
      agent = isHttp
        ? new HttpProxyAgent({ ...options, proxy })
        : (new HttpsProxyAgent({ ...options, proxy }) as unknown as AgentLike)
    } else {
      agent = isHttp ? new PooledHttpAgent(options) : new PooledHttpsAgent(options)
    }
    if (agents.size >= MAX_CACHED_AGENTS) {
      // Rotating exec client certificates produce new keys; drop the oldest pool.
      const [oldestKey, oldest] = agents.entries().next().value as [string, AgentLike]
      agents.delete(oldestKey)
      oldest.destroy()
    }
    agents.set(key, agent)
    return agent
  }

  const handle: HardenedKubeConfig = {
    execAuth,
    destroy: () => {
      for (const agent of agents.values()) agent.destroy()
      agents.clear()
      execAuth.invalidate()
    }
  }
  hardened.set(kc, handle)
  return handle
}
