import { describe, expect, it } from 'vitest'
import { LIST_ERROR_RETRY_MS, resourceListRefetchInterval } from './useLiveRefetchInterval'

describe('resourceListRefetchInterval', () => {
  it('keeps retrying a failed list on the visible tab, even while the watch is live', () => {
    expect(resourceListRefetchInterval({ error: 'socket hang up' }, false, true)).toBe(LIST_ERROR_RETRY_MS)
  })

  it('does not retry a failed list when polling is off (hidden tab, unfocused window, paused)', () => {
    expect(resourceListRefetchInterval({ error: 'socket hang up' }, false, false)).toBe(false)
  })

  it('leaves a loaded list to the watch, or to fallback polling scaled by size', () => {
    expect(resourceListRefetchInterval({ items: [1, 2] }, false, true)).toBe(false)
    expect(resourceListRefetchInterval({ items: [1, 2] }, 10_000, true)).toBe(10_000)
    expect(resourceListRefetchInterval({ items: new Array(2_000).fill(0) }, 10_000, true)).toBe(20_000)
    expect(resourceListRefetchInterval(undefined, 10_000, true)).toBe(10_000)
  })
})
