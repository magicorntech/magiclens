import { describe, expect, it } from 'vitest'
import {
  formatCpuCores,
  metricBasis,
  parseCpuQuantity,
  parseMemoryQuantity,
  podResourceTotals,
  usagePercent
} from './quantity'

describe('parseCpuQuantity', () => {
  it('parses millicores and cores', () => {
    expect(parseCpuQuantity('250m')).toBeCloseTo(0.25)
    expect(parseCpuQuantity('2')).toBe(2)
    expect(parseCpuQuantity(undefined)).toBe(0)
  })
})

describe('parseMemoryQuantity', () => {
  it('parses binary and decimal units', () => {
    expect(parseMemoryQuantity('128Mi')).toBe(128 * 1024 * 1024)
    expect(parseMemoryQuantity('1Gi')).toBe(1024 ** 3)
    expect(parseMemoryQuantity('1000M')).toBe(1e9)
    expect(parseMemoryQuantity(undefined)).toBe(0)
  })
})

describe('usagePercent', () => {
  it('returns null without a request', () => {
    expect(usagePercent(1, 0)).toBeNull()
  })

  it('rounds to one decimal', () => {
    expect(usagePercent(1, 2)).toBe(50)
    expect(usagePercent(3, 2)).toBe(150)
  })
})

describe('quantity edge cases', () => {
  it('parses every Kubernetes suffix and exponent form', () => {
    expect(parseMemoryQuantity('262144k')).toBe(262144 * 1000)
    // VPA / HPA often report memory in milli-bytes.
    expect(parseMemoryQuantity('1288490188800m')).toBeCloseTo(1288490188.8)
    expect(parseMemoryQuantity('1e9')).toBe(1e9)
    expect(parseMemoryQuantity('1.5Gi')).toBe(1.5 * 1024 ** 3)
    expect(parseMemoryQuantity('garbage')).toBe(0)
    expect(parseCpuQuantity('12345678n')).toBeCloseTo(0.012345678)
    expect(parseCpuQuantity('1500u')).toBeCloseTo(0.0015)
    expect(parseCpuQuantity('2k')).toBe(2000)
    expect(parseCpuQuantity('5e-1')).toBeCloseTo(0.5)
  })
})

describe('podResourceTotals', () => {
  it('sums requests and limits across containers', () => {
    const t = podResourceTotals({
      containers: [
        { resources: { requests: { cpu: '100m', memory: '128Mi' }, limits: { cpu: '500m', memory: '256Mi' } } },
        { resources: { requests: { cpu: '50m', memory: '64Mi' }, limits: { cpu: '100m', memory: '64Mi' } } }
      ]
    })
    expect(t.cpuRequest).toBeCloseTo(0.15)
    expect(t.cpuLimit).toBeCloseTo(0.6)
    expect(t.memoryLimit).toBe(320 * 1024 * 1024)
  })

  it('treats a limit-only container as requesting its limit (Kubernetes defaulting)', () => {
    const t = podResourceTotals({ containers: [{ resources: { limits: { cpu: '1', memory: '1Gi' } } }] })
    expect(t.cpuRequest).toBe(1)
    expect(t.memoryRequest).toBe(1024 ** 3)
  })

  it('reports no total when a container is missing the value', () => {
    const t = podResourceTotals({
      containers: [{ resources: { limits: { cpu: '1' }, requests: { cpu: '1' } } }, { resources: {} }]
    })
    expect(t.cpuLimit).toBeNull()
    expect(t.cpuRequest).toBeNull()
    expect(t.memoryLimit).toBeNull()
  })

  it('counts native sidecars but not one-shot init containers', () => {
    const t = podResourceTotals({
      containers: [{ resources: { requests: { cpu: '100m' }, limits: { cpu: '200m' } } }],
      initContainers: [
        { restartPolicy: 'Always', resources: { requests: { cpu: '50m' }, limits: { cpu: '100m' } } },
        { resources: { requests: { cpu: '4' } } }
      ]
    })
    expect(t.cpuRequest).toBeCloseTo(0.15)
    expect(t.cpuLimit).toBeCloseTo(0.3)
  })
})

describe('metricBasis', () => {
  it('prefers the limit — the real ceiling', () => {
    expect(metricBasis(0.5, { request: 0.1, limit: 1 })).toEqual({ kind: 'limit', basis: 1, percent: 50 })
  })

  it('falls back to the request when there is no limit', () => {
    expect(metricBasis(0.55, { request: 0.1, limit: null })).toEqual({ kind: 'request', basis: 0.1, percent: 550 })
  })

  it('shows plain usage when neither is set', () => {
    expect(metricBasis(0.55, { request: null, limit: null })).toEqual({ kind: 'none', basis: null, percent: null })
  })
})

describe('formatCpuCores', () => {
  it('uses millicores below one core', () => {
    expect(formatCpuCores(0.55)).toBe('550m')
    expect(formatCpuCores(0.0004)).toBe('0m')
    expect(formatCpuCores(0.0123)).toBe('12m')
    expect(formatCpuCores(1.25)).toBe('1.25')
    expect(formatCpuCores(12)).toBe('12')
  })
})
