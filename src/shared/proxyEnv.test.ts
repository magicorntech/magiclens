import { describe, expect, it } from 'vitest'
import { hostBypassesProxy, proxyFromEnvironment } from './proxyEnv'

describe('proxyFromEnvironment', () => {
  it('uses HTTPS_PROXY for https servers', () => {
    expect(proxyFromEnvironment('https://api.example.com:6443', { HTTPS_PROXY: 'proxy.corp:3128' })).toBe(
      'http://proxy.corp:3128'
    )
  })

  it('honours lower-case variables', () => {
    expect(proxyFromEnvironment('https://k8s.io', { https_proxy: 'http://p:8080' })).toBe('http://p:8080')
  })

  it('returns null without a proxy', () => {
    expect(proxyFromEnvironment('https://k8s.io', {})).toBeNull()
  })

  it('never proxies loopback', () => {
    expect(proxyFromEnvironment('https://127.0.0.1:6443', { HTTPS_PROXY: 'http://p:1' })).toBeNull()
    expect(proxyFromEnvironment('https://localhost:6443', { HTTPS_PROXY: 'http://p:1' })).toBeNull()
  })

  it('respects NO_PROXY', () => {
    const env = { HTTPS_PROXY: 'http://p:1', NO_PROXY: '.internal,10.0.0.0/8,eks.amazonaws.com' }
    expect(proxyFromEnvironment('https://api.cluster.internal', env)).toBeNull()
    expect(proxyFromEnvironment('https://10.12.0.5:443', env)).toBeNull()
    expect(proxyFromEnvironment('https://ABC.gr7.eu-west-1.eks.amazonaws.com', env)).toBeNull()
    expect(proxyFromEnvironment('https://public.example.com', env)).toBe('http://p:1')
  })
})

describe('hostBypassesProxy', () => {
  it('matches wildcard, port-specific and cidr entries', () => {
    expect(hostBypassesProxy('anything', '443', '*')).toBe(true)
    expect(hostBypassesProxy('a.b.com', '6443', 'b.com:6443')).toBe(true)
    expect(hostBypassesProxy('a.b.com', '443', 'b.com:6443')).toBe(false)
    expect(hostBypassesProxy('192.168.1.10', '443', '192.168.0.0/16')).toBe(true)
    expect(hostBypassesProxy('172.32.0.1', '443', '172.16.0.0/12')).toBe(false)
    expect(hostBypassesProxy('notb.com', '443', 'b.com')).toBe(false)
  })
})
