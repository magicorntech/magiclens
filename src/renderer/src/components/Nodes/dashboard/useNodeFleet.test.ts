import { describe, expect, it } from 'vitest'
import { historyPlaceholder, toHistory, usageHistoryKey, usageHistoryStatus } from './useNodeFleet'

describe('usage history query', () => {
  it('keys by cluster and range', () => {
    expect(usageHistoryKey('c1', '6h')).toEqual(['nodes-usage-history', 'c1', '6h'])
  })

  it('keeps the previous result across a range change in the same cluster', () => {
    const previous = { available: true, cpu: [], memory: [] }
    expect(historyPlaceholder(previous, usageHistoryKey('c1', '1h'), 'c1')).toBe(previous)
  })

  it('drops the previous result after a cluster switch', () => {
    const previous = { available: true, cpu: [], memory: [] }
    expect(historyPlaceholder(previous, usageHistoryKey('c1', '1h'), 'c2')).toBeUndefined()
    expect(historyPlaceholder(previous, undefined, 'c1')).toBeUndefined()
    expect(historyPlaceholder(previous, ['other-query', 'c1'], 'c1')).toBeUndefined()
  })
})

describe('usageHistoryStatus', () => {
  const series = [{ name: 'n1', points: [[1, 2]] as Array<[number, number]> }]
  it('separates loading, failed, no data source and an empty range', () => {
    expect(usageHistoryStatus({ isError: false })).toBe('loading')
    expect(usageHistoryStatus({ isError: true })).toBe('error')
    expect(usageHistoryStatus({ isError: false, data: { available: false, cpu: [], memory: [] } })).toBe('unavailable')
    expect(usageHistoryStatus({ isError: false, data: { available: true, cpu: [], memory: [] } })).toBe('empty')
  })
  it('is ready with one metric only, and keeps cached data through a failed refetch', () => {
    expect(usageHistoryStatus({ isError: false, data: { available: true, cpu: series, memory: [] } })).toBe('ready')
    expect(usageHistoryStatus({ isError: true, data: { available: true, cpu: [], memory: series } })).toBe('ready')
  })
})

describe('toHistory', () => {
  it('clamps to 0–100, converts to milliseconds and drops unusable series', () => {
    const out = toHistory({
      resultType: 'matrix',
      result: [
        { metric: { nodename: 'n1' }, values: [[10, '12.34'], [20, '140'], [30, 'NaN']] },
        { metric: {}, values: [[10, '1']] },
        { metric: { nodename: 'n2' }, values: [] }
      ]
    } as never)
    expect(out).toEqual([{ name: 'n1', points: [[10_000, 12.3], [20_000, 100]] }])
  })
})
