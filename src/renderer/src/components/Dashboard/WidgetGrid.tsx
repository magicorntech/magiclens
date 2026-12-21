import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import './dashboard.css'

/**
 * A 12-column dashboard grid whose widgets the user rearranges by dragging their handle and
 * resizes by dragging their right edge. Order and spans live with the caller; the grid only
 * reports a finished drop or resize. While a drag runs it shows the new order live (other
 * widgets slide aside) and a floating copy of the widget under the pointer.
 *
 * No drag library: pointer events with pointer capture, so mouse, pen and touch all work, and
 * the grip is a button so the keyboard can move (arrows) and resize (Shift+arrows) too.
 */

export interface WidgetGridItem {
  id: string
  span: number
  minSpan: number
  maxSpan: number
  title: string
  content: ReactNode
}

interface WidgetGridProps {
  items: WidgetGridItem[]
  spans: readonly number[]
  onReorder: (ids: string[]) => void
  onResize: (id: string, span: number) => void
  /** Called with a short sentence for screen readers after a move or resize. */
  announce?: (message: string) => void
  labels: {
    moved: (title: string, position: number, total: number) => string
    resized: (title: string, span: number) => string
  }
}

interface WidgetDragApi {
  gripProps: {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => void
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void
  }
  resizeProps: {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => void
  }
  dragging: boolean
  resizing: boolean
  span: number
}

const WidgetDragContext = createContext<Map<string, WidgetDragApi> | null>(null)
const WidgetIdContext = createContext<string | null>(null)

export function useWidgetDrag(): WidgetDragApi | null {
  const map = useContext(WidgetDragContext)
  const id = useContext(WidgetIdContext)
  return map && id ? (map.get(id) ?? null) : null
}

const GAP = 12
const DRAG_THRESHOLD = 4
/** Ignore hit tests briefly after a reorder so widgets that are still sliding don't flip it back. */
const SETTLE_MS = 160

interface DragState {
  id: string
  pointerId: number
  startX: number
  startY: number
  offsetX: number
  offsetY: number
  width: number
  height: number
  started: boolean
  lastMove: number
}

interface ResizeState {
  id: string
  pointerId: number
  left: number
}

/** Narrow grids can't hold the wide-screen spans: a third becomes a half, and so on. */
function effectiveSpan(span: number, gridWidth: number): number {
  if (gridWidth <= 0 || gridWidth >= 960) return span
  if (gridWidth < 640) return 12
  if (span <= 4) return 6
  if (span >= 8) return 12
  return span
}

function moveItem(order: string[], id: string, targetId: string, after: boolean): string[] {
  const next = order.filter((x) => x !== id)
  const at = next.indexOf(targetId)
  if (at < 0) return order
  next.splice(after ? at + 1 : at, 0, id)
  return next
}

export function WidgetGrid({ items, spans, onReorder, onResize, announce, labels }: WidgetGridProps): React.JSX.Element {
  const reduceMotion = useReducedMotion()
  const gridRef = useRef<HTMLDivElement>(null)
  const cellRefs = useRef(new Map<string, HTMLDivElement>())
  const [gridWidth, setGridWidth] = useState(0)
  const [liveOrder, setLiveOrder] = useState<string[] | null>(null)
  const [liveSpan, setLiveSpan] = useState<{ id: string; span: number } | null>(null)
  const [ghost, setGhost] = useState<{ id: string; x: number; y: number; width: number; height: number } | null>(null)
  const drag = useRef<DragState | null>(null)
  const resize = useRef<ResizeState | null>(null)
  const liveOrderRef = useRef<string[] | null>(null)
  const liveSpanRef = useRef<{ id: string; span: number } | null>(null)

  const baseOrder = useMemo(() => items.map((i) => i.id), [items])
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const order = liveOrder ?? baseOrder

  useLayoutEffect(() => {
    const el = gridRef.current
    if (!el) return
    setGridWidth(el.getBoundingClientRect().width)
    const ro = new ResizeObserver(([entry]) => setGridWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const setOrder = (next: string[] | null): void => {
    liveOrderRef.current = next
    setLiveOrder(next)
  }

  const endDrag = useCallback(
    (commit: boolean) => {
      const state = drag.current
      drag.current = null
      document.body.classList.remove('ml-widget-grid--dragging')
      setGhost(null)
      const next = liveOrderRef.current
      setOrder(null)
      if (!state?.started || !commit || !next) return
      if (next.join('|') !== baseOrder.join('|')) {
        onReorder(next)
        const item = byId.get(state.id)
        if (item) announce?.(labels.moved(item.title, next.indexOf(state.id) + 1, next.length))
      }
    },
    [baseOrder, byId, onReorder, announce, labels]
  )

  // Escape drops the drag without moving anything.
  useEffect(() => {
    if (!ghost) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') endDrag(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ghost, endDrag])

  const hitTest = (id: string, x: number, y: number): void => {
    const state = drag.current
    if (!state) return
    const now = performance.now()
    if (now - state.lastMove < SETTLE_MS) return
    const current = liveOrderRef.current ?? baseOrder
    for (const otherId of current) {
      if (otherId === id) continue
      const el = cellRefs.current.get(otherId)
      if (!el) continue
      const r = el.getBoundingClientRect()
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue
      // A full-row widget splits top/bottom; a widget sharing its row splits left/right.
      const fullRow = r.width > (gridRef.current?.getBoundingClientRect().width ?? 0) * 0.75
      const after = fullRow ? y > r.top + r.height / 2 : x > r.left + r.width / 2
      const next = moveItem(current, id, otherId, after)
      if (next.join('|') !== current.join('|')) {
        state.lastMove = now
        setOrder(next)
      }
      return
    }
  }

  const apiFor = (item: WidgetGridItem): WidgetDragApi => {
    const span = liveSpan?.id === item.id ? liveSpan.span : item.span
    return {
      dragging: ghost?.id === item.id,
      resizing: liveSpan?.id === item.id,
      span,
      gripProps: {
        onPointerDown: (e) => {
          if (e.button !== 0) return
          const cell = cellRefs.current.get(item.id)
          if (!cell) return
          const r = cell.getBoundingClientRect()
          drag.current = {
            id: item.id,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            offsetX: e.clientX - r.left,
            offsetY: e.clientY - r.top,
            width: r.width,
            height: r.height,
            started: false,
            lastMove: 0
          }
          // Listen on the window, not with pointer capture on the grip: React moves the widget's
          // node while the order changes, and moving a node drops its pointer capture (the drop
          // never arrived and the widget sprang back).
          const target = window
          const onMove = (ev: PointerEvent): void => {
            const state = drag.current
            if (!state || ev.pointerId !== state.pointerId) return
            if (!state.started) {
              if (Math.hypot(ev.clientX - state.startX, ev.clientY - state.startY) < DRAG_THRESHOLD) return
              state.started = true
              document.body.classList.add('ml-widget-grid--dragging')
              setOrder(baseOrder)
            }
            setGhost({
              id: state.id,
              x: ev.clientX - state.offsetX,
              y: ev.clientY - state.offsetY,
              width: state.width,
              height: Math.min(state.height, 220)
            })
            hitTest(state.id, ev.clientX, ev.clientY)
            autoScroll(gridRef.current, ev.clientY)
          }
          const onUp = (ev: PointerEvent): void => {
            if (drag.current && ev.pointerId !== drag.current.pointerId) return
            target.removeEventListener('pointermove', onMove)
            target.removeEventListener('pointerup', onUp)
            target.removeEventListener('pointercancel', onUp)
            endDrag(ev.type === 'pointerup')
          }
          target.addEventListener('pointermove', onMove)
          target.addEventListener('pointerup', onUp)
          target.addEventListener('pointercancel', onUp)
        },
        onKeyDown: (e) => {
          const at = baseOrder.indexOf(item.id)
          if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            e.preventDefault()
            const allowed = spans.filter((s) => s >= item.minSpan && s <= item.maxSpan)
            const i = allowed.indexOf(item.span)
            const next = allowed[Math.max(0, Math.min(allowed.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))]
            if (next !== undefined && next !== item.span) {
              onResize(item.id, next)
              announce?.(labels.resized(item.title, next))
            }
            return
          }
          const delta = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 0
          if (!delta) return
          e.preventDefault()
          const to = at + delta
          if (to < 0 || to >= baseOrder.length) return
          const next = [...baseOrder]
          next.splice(at, 1)
          next.splice(to, 0, item.id)
          onReorder(next)
          announce?.(labels.moved(item.title, to + 1, next.length))
        }
      },
      resizeProps: {
        onPointerDown: (e) => {
          if (e.button !== 0) return
          const cell = cellRefs.current.get(item.id)
          const grid = gridRef.current
          if (!cell || !grid) return
          e.preventDefault()
          e.stopPropagation()
          // offsetLeft, not the on-screen rect: a widget still sliding into place carries a transform.
          resize.current = { id: item.id, pointerId: e.pointerId, left: grid.getBoundingClientRect().left + cell.offsetLeft }
          document.body.classList.add('ml-widget-grid--resizing')
          const target = window
          const allowed = spans.filter((s) => s >= item.minSpan && s <= item.maxSpan)
          const onMove = (ev: PointerEvent): void => {
            const state = resize.current
            if (!state || ev.pointerId !== state.pointerId) return
            const gw = grid.getBoundingClientRect().width
            const col = (gw - GAP * 11) / 12
            const wanted = (ev.clientX - state.left + GAP) / (col + GAP)
            const snapped = allowed.reduce((best, s) => (Math.abs(s - wanted) < Math.abs(best - wanted) ? s : best), allowed[0])
            if (liveSpanRef.current?.span !== snapped) {
              liveSpanRef.current = { id: item.id, span: snapped }
              setLiveSpan({ id: item.id, span: snapped })
            }
          }
          const onUp = (ev: PointerEvent): void => {
            if (resize.current && ev.pointerId !== resize.current.pointerId) return
            target.removeEventListener('pointermove', onMove)
            target.removeEventListener('pointerup', onUp)
            target.removeEventListener('pointercancel', onUp)
            document.body.classList.remove('ml-widget-grid--resizing')
            resize.current = null
            const final = liveSpanRef.current
            liveSpanRef.current = null
            setLiveSpan(null)
            if (ev.type === 'pointerup' && final && final.span !== item.span) {
              onResize(item.id, final.span)
              announce?.(labels.resized(item.title, final.span))
            }
          }
          target.addEventListener('pointermove', onMove)
          target.addEventListener('pointerup', onUp)
          target.addEventListener('pointercancel', onUp)
        }
      }
    }
  }

  const apis = new Map(items.map((item) => [item.id, apiFor(item)]))
  const ghostItem = ghost ? byId.get(ghost.id) : undefined

  return (
    <WidgetDragContext.Provider value={apis}>
      <div ref={gridRef} className="ml-widget-grid" style={{ gap: GAP }}>
        {order.map((id) => {
          const item = byId.get(id)
          if (!item) return null
          const api = apis.get(id)!
          const span = effectiveSpan(api.span, gridWidth)
          return (
            <motion.div
              key={id}
              ref={(el: HTMLDivElement | null) => {
                if (el) cellRefs.current.set(id, el)
                else cellRefs.current.delete(id)
              }}
              layout={reduceMotion ? false : 'position'}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              className={`ml-widget-grid__cell${api.dragging ? ' is-drag-source' : ''}${api.resizing ? ' is-resizing' : ''}`}
              style={{ gridColumn: `span ${span}` }}
              data-widget={id}
            >
              <WidgetIdContext.Provider value={id}>{item.content}</WidgetIdContext.Provider>
              {api.resizing ? <span className="ml-widget-grid__span-badge">{spanLabel(api.span)}</span> : null}
            </motion.div>
          )
        })}
      </div>
      {ghost && ghostItem ? (
        <div
          className="ml-widget-grid__ghost"
          style={{ left: ghost.x, top: ghost.y, width: ghost.width, height: ghost.height }}
          aria-hidden
        >
          <span className="ml-widget-grid__ghost-title">{ghostItem.title}</span>
        </div>
      ) : null}
    </WidgetDragContext.Provider>
  )
}

/** Plain fraction for a span: what the resize badge and the size menu show. */
export function spanLabel(span: number): string {
  switch (span) {
    case 3:
      return '¼'
    case 4:
      return '⅓'
    case 6:
      return '½'
    case 8:
      return '⅔'
    case 9:
      return '¾'
    default:
      return '1/1'
  }
}

/** Scroll the page while a dragged widget nears its top or bottom edge. */
function autoScroll(grid: HTMLElement | null, y: number): void {
  let scroller = grid?.parentElement ?? null
  while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY))) {
    scroller = scroller.parentElement
  }
  if (!scroller) return
  const r = scroller.getBoundingClientRect()
  const edge = 56
  if (y < r.top + edge) scroller.scrollTop -= Math.ceil((r.top + edge - y) / 4)
  else if (y > r.bottom - edge) scroller.scrollTop += Math.ceil((y - (r.bottom - edge)) / 4)
}
