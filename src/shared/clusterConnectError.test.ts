import { describe, expect, it } from 'vitest'
import { classifyClusterConnectError } from './clusterConnectError'

function errno(code: string, message = code): Error {
  return Object.assign(new Error(message), { code })
}

describe('classifyClusterConnectError', () => {
  it('flags macOS Local Network blocks on EHOSTUNREACH', () => {
    const r = classifyClusterConnectError(errno('EHOSTUNREACH', 'connect EHOSTUNREACH 10.0.0.1:6443'), {
      platform: 'darwin'
    })
    expect(r.kind).toBe('unreachable')
    expect(r.message).toMatch(/Local Network/)
  })

  it('classifies DNS failures', () => {
    expect(classifyClusterConnectError(errno('ENOTFOUND', 'getaddrinfo ENOTFOUND api.x')).kind).toBe('dns')
  })

  it('classifies timeouts', () => {
    expect(classifyClusterConnectError(new Error('Connection timed out after 30s')).kind).toBe('timeout')
  })

  it('passes exec plugin errors through unchanged', () => {
    const err = new Error('Authentication plugin "aws" failed: token expired')
    const r = classifyClusterConnectError(err)
    expect(r.kind).toBe('auth-plugin')
    expect(r.message).toBe(err.message)
  })

  it('reads HTTP status from client-node ApiException-like errors', () => {
    expect(classifyClusterConnectError({ code: 401, body: '{"message":"Unauthorized"}' }).kind).toBe('unauthorized')
    expect(classifyClusterConnectError({ code: 403, body: 'forbidden' }).kind).toBe('forbidden')
  })

  it('keeps the raw text for unknown failures', () => {
    expect(classifyClusterConnectError(new Error('weird')).message).toBe('weird')
  })
})
