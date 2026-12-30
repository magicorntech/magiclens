/**
 * Whether the last thing the person did was a key press or a pointer press.
 *
 * A change made from the keyboard lands at once: someone who pressed a key to get somewhere reads
 * an animation on every press as lag. `playEnter` asks here, and CSS reads
 * `html[data-ml-input='keyboard']`.
 */

type Modality = 'keyboard' | 'pointer'

const ATTRIBUTE = 'data-ml-input'
/** Held with a click, these say nothing about how the change was made. */
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn'])

let last: Modality = 'pointer'

export function lastInputWasKeyboard(): boolean {
  return last === 'keyboard'
}

function set(next: Modality): void {
  if (last === next) return
  last = next
  document.documentElement.setAttribute(ATTRIBUTE, next)
}

/** Start listening on `target`; returns the function that stops it. */
export function installInputModality(target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
  const onKeyDown = (event: Event): void => {
    if (!MODIFIER_KEYS.has((event as KeyboardEvent).key)) set('keyboard')
  }
  const onPointerDown = (): void => set('pointer')
  // Capture: a handler that stops the event further down must not hide it from here.
  target.addEventListener('keydown', onKeyDown, true)
  target.addEventListener('pointerdown', onPointerDown, true)
  return () => {
    target.removeEventListener('keydown', onKeyDown, true)
    target.removeEventListener('pointerdown', onPointerDown, true)
    last = 'pointer'
    document.documentElement.removeAttribute(ATTRIBUTE)
  }
}
