/*
 * Themed hover text for tables. Cells, links and dots in resource tables carry a native `title`,
 * which the OS draws in its own grey box. This swaps that for a tooltip in the app's theme: on
 * hover the `title` is parked in `data-ml-title` (so the native one never shows) and put back on
 * leave. A title that only repeats the element's own text is shown only when that text is cut off.
 * Titles on the element's ancestors are parked too: antd puts one on an ellipsis cell and the app
 * one on the text inside it, and with only the inner one parked the browser fell back to the
 * cell's, so its grey box showed next to the themed one.
 * One delegated listener for the whole document; no React tree per cell.
 */

const SCOPE = '.ant-table-wrapper'
const SHOW_DELAY = 350
const GAP = 6
const EDGE = 8

let tip: HTMLDivElement | null = null
let current: HTMLElement | null = null
/** Every element whose `title` is parked while `current` is hovered: it and its ancestors. */
let parked: HTMLElement[] = []
let timer = 0

function tipEl(): HTMLDivElement {
  if (tip) return tip
  tip = document.createElement('div')
  tip.className = 'ml-title-tip'
  tip.setAttribute('role', 'tooltip')
  tip.id = 'ml-title-tip'
  document.body.appendChild(tip)
  return tip
}

function isTruncated(el: HTMLElement): boolean {
  if (el.scrollWidth > el.clientWidth + 1) return true
  // antd ellipsis cells clip an inner element, not the cell itself: check that one only.
  const inner = el.firstElementChild as HTMLElement | null
  return !!inner && inner.scrollWidth > inner.clientWidth + 1
}

function worthShowing(el: HTMLElement, text: string): boolean {
  if (!text.trim()) return false
  const own = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  return own !== text.replace(/\s+/g, ' ').trim() || isTruncated(el)
}

function place(el: HTMLElement): void {
  const t = tipEl()
  const r = el.getBoundingClientRect()
  const w = t.offsetWidth
  const h = t.offsetHeight
  const above = r.top - GAP - h >= EDGE
  const top = above ? r.top - GAP - h : Math.min(r.bottom + GAP, window.innerHeight - EDGE - h)
  const left = Math.min(Math.max(EDGE, r.left + r.width / 2 - w / 2), window.innerWidth - EDGE - w)
  t.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
  t.dataset.side = above ? 'top' : 'bottom'
}

function park(el: HTMLElement): void {
  for (let node: HTMLElement | null = el; node && node !== document.body; node = node.parentElement) {
    if (!node.hasAttribute('title')) continue
    node.setAttribute('data-ml-title', node.getAttribute('title') ?? '')
    node.removeAttribute('title')
    parked.push(node)
  }
}

function release(el: HTMLElement): void {
  for (const node of parked) {
    const text = node.getAttribute('data-ml-title')
    if (text != null && !node.hasAttribute('title')) node.setAttribute('title', text)
    node.removeAttribute('data-ml-title')
  }
  parked = []
  el.removeAttribute('aria-describedby')
}

function hide(): void {
  window.clearTimeout(timer)
  if (current) release(current)
  current = null
  if (tip) tip.dataset.open = 'false'
}

function show(el: HTMLElement, text: string): void {
  const t = tipEl()
  t.textContent = text
  t.dataset.open = 'true'
  el.setAttribute('aria-describedby', t.id)
  place(el)
}

function onOver(event: PointerEvent): void {
  if (event.pointerType === 'touch') return
  const target = event.target
  if (!(target instanceof Element)) return
  const el = target.closest<HTMLElement>('[title], [data-ml-title]')
  if (el === current) return
  hide()
  if (!el || !el.closest(SCOPE)) return
  const text = el.getAttribute('title') ?? el.getAttribute('data-ml-title') ?? ''
  park(el)
  current = el
  if (!worthShowing(el, text)) return
  timer = window.setTimeout(() => {
    if (current === el && el.isConnected) show(el, text)
  }, SHOW_DELAY)
}

function onOut(event: PointerEvent): void {
  if (!current) return
  const next = event.relatedTarget
  if (next instanceof Node && current.contains(next)) return
  hide()
}

let installed = false

/** Install once at startup. */
export function installTableTitleTips(): void {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('pointerover', onOver, true)
  document.addEventListener('pointerout', onOut, true)
  document.addEventListener('pointerdown', hide, true)
  document.addEventListener('keydown', hide, true)
  window.addEventListener('scroll', hide, true)
  window.addEventListener('blur', hide)
}
