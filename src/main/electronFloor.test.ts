import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Electron 43.0.0 ships Node 24.17, where every chunked response read through the pooled
 * keep-alive agent (k8s/kubeTransport.ts, node-fetch 2) ends in "Premature close": no real
 * cluster connects, while demo mode, which makes no requests, looks fine. 43.9.2 (Node 24.23)
 * is the release this was checked against and the one the installers ship.
 */
const FLOOR = [43, 9, 2] as const

const ROOT = resolve(__dirname, '../..')

function readJson(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(ROOT, name), 'utf8')) as Record<string, unknown>
}

function parseVersion(text: string): number[] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(text)
  return match ? match.slice(1).map(Number) : null
}

/** Lowest version a `^x.y.z`, `~x.y.z`, `>=x.y.z` or exact range lets in; null for other shapes. */
function lowestAllowed(range: string): number[] | null {
  return parseVersion(range.replace(/^(\^|~|>=)\s*/, ''))
}

function atLeastFloor(version: number[] | null): boolean {
  if (!version) return false
  for (let i = 0; i < FLOOR.length; i += 1) {
    if (version[i] !== FLOOR[i]) return version[i] > FLOOR[i]
  }
  return true
}

describe('Electron version floor', () => {
  it('reads the lowest version of a range', () => {
    expect(lowestAllowed('^43.9.2')).toEqual([43, 9, 2])
    expect(lowestAllowed('>=44.0.0')).toEqual([44, 0, 0])
    expect(lowestAllowed('43.x')).toBeNull()
    expect(atLeastFloor([43, 0, 0])).toBe(false)
    expect(atLeastFloor([43, 9, 2])).toBe(true)
    expect(atLeastFloor([43, 10, 0])).toBe(true)
    expect(atLeastFloor([44, 0, 0])).toBe(true)
  })

  it('package.json lets in no Electron older than 43.9.2', () => {
    const dev = readJson('package.json').devDependencies as Record<string, string>
    expect(atLeastFloor(lowestAllowed(dev.electron)), `electron range "${dev.electron}"`).toBe(true)
  })

  it('the lockfile agrees with package.json and resolves 43.9.2 or newer', () => {
    const packages = readJson('package-lock.json').packages as Record<
      string,
      { version?: string; devDependencies?: Record<string, string> }
    >
    const dev = readJson('package.json').devDependencies as Record<string, string>
    expect(packages['']?.devDependencies?.electron).toBe(dev.electron)
    const resolved = packages['node_modules/electron']?.version ?? ''
    expect(atLeastFloor(parseVersion(resolved)), `locked electron "${resolved}"`).toBe(true)
  })
})
