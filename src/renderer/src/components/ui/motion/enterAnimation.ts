import { useLayoutEffect, type RefObject } from 'react'

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

/**
 * Fade a view in with a short rise when it comes on screen: switching tabs or clusters. Web
 * Animations with no fill, so nothing (opacity, transform) is left on the element afterwards and
 * fixed-position children are only offset for the 200 ms it runs. Skipped under reduced motion.
 */
export function playEnter(el: HTMLElement | null, distance = 6, duration = 200): void {
  if (!el || typeof el.animate !== 'function' || prefersReducedMotion()) return
  // Inside a view that is already fading in (a cluster switch), one fade is enough. Tracked here
  // rather than with getAnimations(), which forces a style pass over the whole document.
  const now = performance.now()
  if (lastEnter && lastEnter.el !== el && now < lastEnter.until && lastEnter.el.contains(el)) return
  running.get(el)?.cancel()
  const animation = el.animate(
    [
      { opacity: 0, transform: `translateY(${distance}px)` },
      { opacity: 1, transform: 'translateY(0)' }
    ],
    { duration, easing: EASE_OUT }
  )
  running.set(el, animation)
  lastEnter = { el, until: now + duration }
}

const running = new WeakMap<HTMLElement, Animation>()
let lastEnter: { el: HTMLElement; until: number } | null = null

/** Play the enter animation on `ref` whenever `key` changes while `active` (and on first show). */
export function useEnterAnimation(
  ref: RefObject<HTMLElement | null>,
  key: unknown,
  active = true,
  distance?: number
): void {
  useLayoutEffect(() => {
    if (active) playEnter(ref.current, distance)
  }, [ref, key, active, distance])
}
