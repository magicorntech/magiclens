// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playEnter } from './enterAnimation'
import { installInputModality, lastInputWasKeyboard } from './inputModality'

function element(): { el: HTMLElement; animate: ReturnType<typeof vi.fn> } {
  const el = document.createElement('div')
  const animate = vi.fn(() => ({ cancel: vi.fn() }))
  ;(el as unknown as { animate: unknown }).animate = animate
  return { el, animate }
}

const press = (type: 'keydown' | 'pointerdown', key?: string): void => {
  window.dispatchEvent(type === 'keydown' ? new KeyboardEvent('keydown', { key }) : new Event('pointerdown'))
}

describe('input modality', () => {
  let stop: () => void
  beforeEach(() => {
    stop = installInputModality()
  })
  afterEach(() => stop())

  it('starts as a pointer and follows the last press', () => {
    expect(lastInputWasKeyboard()).toBe(false)
    press('keydown', 'Tab')
    expect(lastInputWasKeyboard()).toBe(true)
    expect(document.documentElement.getAttribute('data-ml-input')).toBe('keyboard')
    press('pointerdown')
    expect(lastInputWasKeyboard()).toBe(false)
    expect(document.documentElement.getAttribute('data-ml-input')).toBe('pointer')
  })

  it('does not take a modifier held with a click for the keyboard', () => {
    press('pointerdown')
    press('keydown', 'Meta')
    press('keydown', 'Shift')
    expect(lastInputWasKeyboard()).toBe(false)
  })

  it('leaves nothing behind when stopped', () => {
    press('keydown', 'a')
    stop()
    expect(lastInputWasKeyboard()).toBe(false)
    expect(document.documentElement.hasAttribute('data-ml-input')).toBe(false)
    press('keydown', 'a')
    expect(lastInputWasKeyboard()).toBe(false)
  })
})

describe('playEnter', () => {
  let stop: () => void
  beforeEach(() => {
    stop = installInputModality()
  })
  afterEach(() => stop())

  it('fades and rises by default, on the compositor properties only', () => {
    const { el, animate } = element()
    playEnter(el)
    const [frames, options] = animate.mock.calls[0] as [Keyframe[], KeyframeAnimationOptions]
    expect(frames.map((frame) => Object.keys(frame).sort())).toEqual([
      ['opacity', 'transform'],
      ['opacity', 'transform']
    ])
    expect(options.duration).toBe(200)
    expect(options.fill).toBeUndefined()
  })

  it('only fades when the distance is 0, so nothing inside is offset', () => {
    const { el, animate } = element()
    playEnter(el, 0, 150)
    const [frames, options] = animate.mock.calls[0] as [Keyframe[], KeyframeAnimationOptions]
    expect(frames).toEqual([{ opacity: 0 }, { opacity: 1 }])
    expect(options.duration).toBe(150)
  })

  it('does not animate a change made from the keyboard', () => {
    const { el, animate } = element()
    press('keydown', 'Tab')
    playEnter(el)
    expect(animate).not.toHaveBeenCalled()
    press('pointerdown')
    playEnter(el)
    expect(animate).toHaveBeenCalledTimes(1)
  })

  it('does not animate under reduced motion', () => {
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({ matches: query.includes('reduce') })) as typeof window.matchMedia
    const { el, animate } = element()
    playEnter(el)
    expect(animate).not.toHaveBeenCalled()
    window.matchMedia = original
  })

  it('plays one fade when a view inside a view that is fading in asks too', () => {
    const outer = element()
    const inner = element()
    outer.el.appendChild(inner.el)
    playEnter(outer.el, 0, 150)
    playEnter(inner.el)
    expect(outer.animate).toHaveBeenCalledTimes(1)
    expect(inner.animate).not.toHaveBeenCalled()
  })
})
