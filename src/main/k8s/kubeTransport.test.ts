import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HttpMethod, IsomorphicFetchHttpLibrary, RequestContext } from '@kubernetes/client-node'
import { installTransientRetry, isRetrySafeRequest, isTransientSocketError } from './kubeTransport'

/** Drops the first `resets` connections per path without answering, then replies 200. */
function flakyServer(resets: number): { server: http.Server; hits: Map<string, number> } {
  const hits = new Map<string, number>()
  const server = http.createServer((req, res) => {
    const key = `${req.method} ${req.url}`
    const n = (hits.get(key) ?? 0) + 1
    hits.set(key, n)
    if (n <= resets) {
      req.socket.destroy()
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end('{"gitVersion":"v1.31.0"}')
  })
  return { server, hits }
}

describe('transient socket retry', () => {
  const { server, hits } = flakyServer(1)
  let base = ''

  beforeAll(async () => {
    installTransientRetry()
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it('retries a GET whose connection was reset and returns the second answer', async () => {
    const response = await new IsomorphicFetchHttpLibrary()
      .send(new RequestContext(`${base}/version`, HttpMethod.GET))
      .toPromise()
    expect(response.httpStatusCode).toBe(200)
    expect(hits.get('GET /version')).toBe(2)
  })

  it('retries read-only access reviews', async () => {
    const url = `${base}/apis/authorization.k8s.io/v1/selfsubjectaccessreviews`
    const response = await new IsomorphicFetchHttpLibrary().send(new RequestContext(url, HttpMethod.POST)).toPromise()
    expect(response.httpStatusCode).toBe(200)
    expect(hits.get('POST /apis/authorization.k8s.io/v1/selfsubjectaccessreviews')).toBe(2)
  })

  it('never repeats a write', async () => {
    const send = new IsomorphicFetchHttpLibrary()
      .send(new RequestContext(`${base}/api/v1/namespaces/default/pods`, HttpMethod.POST))
      .toPromise()
    await expect(send).rejects.toThrow(/socket hang up|ECONNRESET/)
    expect(hits.get('POST /api/v1/namespaces/default/pods')).toBe(1)
  })
})

describe('retry classification', () => {
  it('treats resets and hang-ups as transient, other failures not', () => {
    expect(isTransientSocketError({ code: 'ECONNRESET' })).toBe(true)
    expect(isTransientSocketError(new Error('request failed, reason: socket hang up'))).toBe(true)
    expect(isTransientSocketError({ code: 'ENOTFOUND' })).toBe(false)
    expect(isTransientSocketError(new Error('Unauthorized'))).toBe(false)
  })

  it('only repeats safe requests', () => {
    expect(isRetrySafeRequest('GET', 'https://k/api/v1/pods')).toBe(true)
    expect(isRetrySafeRequest('DELETE', 'https://k/api/v1/namespaces/a/pods/b')).toBe(false)
    expect(isRetrySafeRequest('PATCH', 'https://k/apis/apps/v1/namespaces/a/deployments/b')).toBe(false)
    expect(isRetrySafeRequest('POST', 'https://k/apis/authorization.k8s.io/v1/selfsubjectrulesreviews')).toBe(true)
  })
})
