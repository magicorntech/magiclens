import { formatCpuCores } from '@shared/quantity'

/**
 * CPU for people: millicores under one core ("7m", like kubectl), cores above ("1.4 cores").
 * "0.01 cores" hid everything between 5m and 14m behind one number and repeated on chart axes.
 */
export function formatCores(cores: number): string {
  if (!Number.isFinite(cores)) return '—'
  if (cores === 0) return '0 cores'
  const text = formatCpuCores(cores)
  return Math.abs(cores) < 1 ? text : `${text} cores`
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex++
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`
}

export function percentOf(value: number | undefined, total: number): number | undefined {
  if (value === undefined || total <= 0) return undefined
  // Not clamped: a node using 18 GiB of 14 GiB allocatable is at 129%, and saying "100%" hides
  // exactly the overcommit people open this view to find. Bars clamp their own width.
  const pct = (value / total) * 100
  return Math.round(pct * 10) / 10
}

export function nodeResourcePercent(
  usage: number | undefined,
  allocatable: number,
  capacity: number
): number | undefined {
  const total = allocatable > 0 ? allocatable : capacity
  return percentOf(usage, total)
}
