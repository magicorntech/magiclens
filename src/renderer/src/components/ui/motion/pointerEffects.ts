/**
 * Mouse spotlight + magnetic buttons, done with one delegated, rAF-throttled pointermove
 * listener that only writes CSS custom properties — no React state, no per-element listeners,
 * so hovering never re-renders anything. The visuals live in styles/motion-ui.css.
 */

/** Surfaces that get a soft light following the cursor. */
const SPOTLIGHT_SELECTOR = '.ml-spotlight, .ml-overview-stat'
/** Controls that lean a few pixels toward the cursor. */
const MAGNETIC_SELECTOR = '[data-magnetic], .ml-ai-chrome-btn'
const MAGNETIC_STRENGTH = 0.22
const MAGNETIC_MAX_PX = 4

let installed = false

export function installPointerEffects(): void {
  if (installed || typeof window === 'undefined') return
  installed = true

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0
  let last: PointerEvent | null = null
  let magnet: HTMLElement | null = null

  const releaseMagnet = (): void => {
    if (!magnet) return
    magnet.style.removeProperty('--ml-mag-x')
    magnet.style.removeProperty('--ml-mag-y')
    magnet = null
  }

  const apply = (): void => {
    frame = 0
    const event = last
    if (!event || !(event.target instanceof Element)) return
    if (document.documentElement.classList.contains('ml-app-inactive')) return

    const spot = event.target.closest<HTMLElement>(SPOTLIGHT_SELECTOR)
    if (spot) {
      const rect = spot.getBoundingClientRect()
      spot.style.setProperty('--ml-spot-x', `${Math.round(event.clientX - rect.left)}px`)
      spot.style.setProperty('--ml-spot-y', `${Math.round(event.clientY - rect.top)}px`)
    }

    const nextMagnet = reduced.matches ? null : event.target.closest<HTMLElement>(MAGNETIC_SELECTOR)
    if (nextMagnet !== magnet) releaseMagnet()
    if (nextMagnet) {
      magnet = nextMagnet
      const rect = nextMagnet.getBoundingClientRect()
      const clamp = (v: number): number => Math.max(-MAGNETIC_MAX_PX, Math.min(MAGNETIC_MAX_PX, v))
      const dx = clamp((event.clientX - (rect.left + rect.width / 2)) * MAGNETIC_STRENGTH)
      const dy = clamp((event.clientY - (rect.top + rect.height / 2)) * MAGNETIC_STRENGTH)
      nextMagnet.style.setProperty('--ml-mag-x', `${dx.toFixed(1)}px`)
      nextMagnet.style.setProperty('--ml-mag-y', `${dy.toFixed(1)}px`)
    }
  }

  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return
      last = event
      if (!frame) frame = requestAnimationFrame(apply)
    },
    { passive: true }
  )
  document.addEventListener('pointerleave', releaseMagnet)
  window.addEventListener('blur', releaseMagnet)
}
