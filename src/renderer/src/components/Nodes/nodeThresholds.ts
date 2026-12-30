/**
 * One set of limits for the Nodes page. The tick on the rings and bars, the warning tone in the
 * map and the insights, and the threshold line in the history charts all read from here, so a
 * node is "hot" at the same value everywhere.
 */

/** Share of a node's CPU, memory or disk (percent) from which it counts as running hot. */
export const HOT_PERCENT = 85

/** Lines the history charts draw: past this the colors repeat and the chart stops reading. */
export const MAX_HISTORY_LINES = 8

/** Rows in each Top consumers list. */
export const TOP_CONSUMERS_LIMIT = 5

export function isHot(percent: number | null | undefined): boolean {
  return percent != null && Number.isFinite(percent) && percent >= HOT_PERCENT
}
