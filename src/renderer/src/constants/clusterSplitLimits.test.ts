// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { RESOURCE_TABLE_DETAIL_MIN_PX, RESOURCE_TABLE_LIST_MIN_PX, hasRoomForSidePanel } from './clusterSplitLimits'

describe('hasRoomForSidePanel', () => {
  const needed = RESOURCE_TABLE_LIST_MIN_PX + RESOURCE_TABLE_DETAIL_MIN_PX + 16

  it('needs the list, the detail panel and the divider side by side', () => {
    expect(hasRoomForSidePanel(needed)).toBe(true)
    expect(hasRoomForSidePanel(needed - 1)).toBe(false)
  })

  it('gives the same answer across a resize that stays on one side of the limit', () => {
    expect([needed + 1, needed + 240, 4000].map(hasRoomForSidePanel)).toEqual([true, true, true])
    expect([0, 320, needed - 40].map(hasRoomForSidePanel)).toEqual([false, false, false])
  })
})
