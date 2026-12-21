import { describe, expect, it } from 'vitest'
import { matchNodeName } from './nodeNameMatch'

describe('matchNodeName', () => {
  const ipNodes = ['10.170.40.54', '10.170.40.138']

  it('matches exact names', () => {
    expect(matchNodeName('10.170.40.138', ipNodes)).toBe('10.170.40.138')
  })

  it('never matches a different IP node by its first label', () => {
    // Every IP shares the first label "10": this used to map other nodes onto 10.170.40.54.
    expect(matchNodeName('10.170.40.99', ipNodes)).toBeUndefined()
  })

  it('matches an exporter instance with a port to its IP node', () => {
    expect(matchNodeName('10.170.40.138:9100', ipNodes)).toBe('10.170.40.138')
  })

  it('matches a short host name to its fully qualified node and back', () => {
    expect(matchNodeName('worker-1', ['worker-1.eu-west-1.compute.internal'])).toBe(
      'worker-1.eu-west-1.compute.internal'
    )
    expect(matchNodeName('worker-1.eu-west-1.compute.internal', ['worker-1'])).toBe('worker-1')
  })

  it('does not match different hosts', () => {
    expect(matchNodeName('worker-2', ['worker-1.example.com'])).toBeUndefined()
  })
})
