import { useCallback, useState } from 'react'

export interface ResizableHeightConfig {
  storageKey: string
  min: number
  max: number
  defaultHeight: number
  autoUntilCustomizedKey?: string
}

export function clampHeight(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function readStoredHeight(config: ResizableHeightConfig): number {
  try {
    const raw = localStorage.getItem(config.storageKey)
    const n = raw ? Number(raw) : config.defaultHeight
    return Number.isFinite(n) ? clampHeight(n, config.min, config.max) : config.defaultHeight
  } catch {
    return config.defaultHeight
  }
}

function persistHeight(storageKey: string, height: number): void {
  try {
    localStorage.setItem(storageKey, String(height))
  } catch {
    // ignore
  }
}

function readCustomized(autoKey?: string): boolean {
  if (!autoKey) return true
  try {
    return localStorage.getItem(autoKey) === '1'
  } catch {
    return false
  }
}

/**
 * A panel height the user can drag. With `autoUntilCustomizedKey` the panel sizes itself to its
 * content until the first drag, and `resetToAuto` hands it back to its content afterwards.
 */
export function useResizableHeight(config: ResizableHeightConfig) {
  const [height, setHeight] = useState(() => readStoredHeight(config))
  const [isCustomized, setIsCustomized] = useState(() => readCustomized(config.autoUntilCustomizedKey))

  const updateHeight = useCallback(
    (next: number, options?: { markCustomized?: boolean; persist?: boolean }) => {
      const clamped = clampHeight(next, config.min, config.max)
      setHeight(clamped)
      if (options?.persist !== false) persistHeight(config.storageKey, clamped)
      const markCustomized = options?.markCustomized !== false
      if (markCustomized && config.autoUntilCustomizedKey) {
        try {
          localStorage.setItem(config.autoUntilCustomizedKey, '1')
        } catch {
          // ignore
        }
        setIsCustomized(true)
      }
    },
    [config.autoUntilCustomizedKey, config.min, config.max, config.storageKey]
  )

  const startResize = useCallback(
    (e: React.MouseEvent, currentHeight: number) => {
      e.preventDefault()
      e.stopPropagation()
      const startY = e.clientY
      const startHeight = currentHeight
      // One layout per frame while dragging; storage is written once, on release. Each mousemove
      // used to re-render the whole page and write localStorage synchronously.
      let pending: number | null = null
      let frame = 0
      const onMove = (ev: MouseEvent): void => {
        pending = startHeight + (ev.clientY - startY)
        if (frame) return
        frame = requestAnimationFrame(() => {
          frame = 0
          if (pending !== null) updateHeight(pending, { persist: false })
        })
      }
      const onUp = (): void => {
        if (frame) cancelAnimationFrame(frame)
        if (pending !== null) updateHeight(pending)
        document.removeEventListener('mousemove', onMove)
        document.removeEventListener('mouseup', onUp)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
      }
      document.body.style.cursor = 'row-resize'
      document.body.style.userSelect = 'none'
      document.addEventListener('mousemove', onMove)
      document.addEventListener('mouseup', onUp)
    },
    [updateHeight]
  )

  const resetToAuto = useCallback(() => {
    if (!config.autoUntilCustomizedKey) return
    try {
      localStorage.removeItem(config.autoUntilCustomizedKey)
    } catch {
      // ignore
    }
    setIsCustomized(false)
  }, [config.autoUntilCustomizedKey])

  return { height, updateHeight, startResize, isCustomized, resetToAuto }
}
