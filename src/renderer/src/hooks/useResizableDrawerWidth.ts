import { useCallback, useEffect, useRef, useState } from 'react'

interface UseResizableDrawerWidthOptions {
  /** localStorage key the chosen width is persisted under. */
  storageKey: string
  /** Width to fall back to when nothing is stored yet. */
  defaultWidth: number
  minWidth?: number
  /** Hard cap in px, applied on top of `maxRatio`. */
  maxWidth?: number
  /** Widest the panel may grow, as a fraction of the window width. */
  maxRatio?: number
  /**
   * Pixels of window width that must stay free for the rest of the layout (rails + content),
   * so a docked panel can never squeeze the main view below a usable width.
   */
  reservePx?: number
  /**
   * Which edge of the window the panel is docked on.
   * Left-docked rails grow when the handle is dragged right; right-docked drawers grow left.
   */
  edge?: 'left' | 'right'
  /**
   * Paints the width while dragging without a React render. Return true when the panel was
   * resized directly; the state update then waits for pointer-up, so the parent tree (and
   * everything below it) re-renders once per drag instead of once per frame.
   */
  applyLiveWidth?: (handle: HTMLElement, px: number) => boolean
}

interface ResizeHandleProps {
  onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void
  onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => void
  onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => void
  onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => void
  /** Capture lost without a pointer-up (window blur, another pointer): end the drag anyway. */
  onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => void
  onDoubleClick: (e: React.MouseEvent<HTMLButtonElement>) => void
}

interface ResizableDrawerWidth {
  width: number
  resizing: boolean
  handleProps: ResizeHandleProps
}

function readStoredWidth(key: string): number | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const n = Number(raw)
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

/**
 * Drag-to-resize width for a docked panel, persisted per `storageKey`.
 * Right-docked drawers grow when dragged left; left-docked rails grow when dragged right.
 * Double-click the handle to restore `defaultWidth`.
 */
export function useResizableDrawerWidth({
  storageKey,
  defaultWidth,
  minWidth = 360,
  maxWidth,
  maxRatio = 0.7,
  reservePx = 0,
  edge = 'right',
  applyLiveWidth
}: UseResizableDrawerWidthOptions): ResizableDrawerWidth {
  const applyLiveRef = useRef(applyLiveWidth)
  applyLiveRef.current = applyLiveWidth
  const clamp = useCallback(
    (px: number): number => {
      const ratioCap = Math.max(minWidth, Math.floor(window.innerWidth * maxRatio))
      const reserveCap = reservePx > 0 ? window.innerWidth - reservePx : ratioCap
      const max = Math.max(minWidth, Math.min(ratioCap, reserveCap, maxWidth ?? ratioCap))
      return Math.min(max, Math.max(minWidth, Math.round(px)))
    },
    [minWidth, maxWidth, maxRatio, reservePx]
  )

  const [width, setWidth] = useState(() => clamp(readStoredWidth(storageKey) ?? defaultWidth))
  const [resizing, setResizing] = useState(false)
  const widthRef = useRef(width)
  widthRef.current = width
  const dragRef = useRef<{
    startX: number
    startWidth: number
    latest: number
    wrapper: HTMLElement | null
    handle: HTMLElement
    frame: number
  } | null>(null)

  // Limits can change after mount (a cap measured from the layout); keep the width inside them.
  // Clamped from the stored width, not the current one, so a panel squeezed by a narrow host
  // goes back to the chosen width when the host grows again. Nothing stored: the default.
  useEffect(() => {
    setWidth(clamp(readStoredWidth(storageKey) ?? defaultWidth))
  }, [clamp, defaultWidth, storageKey])

  useEffect(() => {
    // Skipped mid-drag: the drag clamps its own frames and stores the result on release.
    const onWindowResize = (): void => {
      if (!dragRef.current) setWidth(clamp(readStoredWidth(storageKey) ?? defaultWidth))
    }
    window.addEventListener('resize', onWindowResize)
    return () => window.removeEventListener('resize', onWindowResize)
  }, [clamp, defaultWidth, storageKey])

  const writeStored = useCallback(
    (px: number): void => {
      try {
        localStorage.setItem(storageKey, String(px))
      } catch {
        /* ignore quota / private mode */
      }
    },
    [storageKey]
  )

  const persist = useCallback(
    (px: number): void => {
      const next = clamp(px)
      setWidth(next)
      writeStored(next)
    },
    [clamp, writeStored]
  )

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.detail === 2) return
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      const wrapper = e.currentTarget.closest('.ant-drawer')?.querySelector<HTMLElement>(
        '.ant-drawer-content-wrapper'
      )
      // Ant Design animates every width change. Follow the pointer on the element
      // itself so the panel does not ease toward each update.
      if (wrapper) wrapper.style.transition = 'none'
      dragRef.current = {
        startX: e.clientX,
        startWidth: widthRef.current,
        latest: widthRef.current,
        wrapper: wrapper ?? null,
        handle: e.currentTarget,
        frame: 0
      }
      setResizing(true)
      document.body.classList.add('ml-detail-resizing')
    },
    []
  )

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current
      if (!drag) return
      const delta = edge === 'left' ? e.clientX - drag.startX : drag.startX - e.clientX
      const next = clamp(drag.startWidth + delta)
      drag.latest = next
      if (drag.wrapper) {
        drag.wrapper.style.width = `${next}px`
        return
      }
      if (drag.frame) return
      drag.frame = window.requestAnimationFrame(() => {
        const current = dragRef.current
        if (!current) return
        current.frame = 0
        if (applyLiveRef.current?.(current.handle, current.latest)) return
        setWidth(current.latest)
      })
    },
    [clamp, edge]
  )

  const endResize = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current
      if (!drag) return
      if (drag.frame) window.cancelAnimationFrame(drag.frame)
      dragRef.current = null
      if (drag.wrapper) drag.wrapper.style.transition = ''
      setResizing(false)
      const next = clamp(drag.latest)
      setWidth(next)
      writeStored(next)
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        /* already released */
      }
      document.body.classList.remove('ml-detail-resizing')
    },
    [clamp, writeStored]
  )

  useEffect(() => () => document.body.classList.remove('ml-detail-resizing'), [])

  const onDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault()
      e.stopPropagation()
      persist(defaultWidth)
    },
    [persist, defaultWidth]
  )

  return {
    width,
    resizing,
    handleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endResize,
      onPointerCancel: endResize,
      onLostPointerCapture: endResize,
      onDoubleClick
    }
  }
}
