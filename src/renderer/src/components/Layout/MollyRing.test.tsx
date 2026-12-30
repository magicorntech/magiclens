// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { alignRingClocks, MollyRing } from './MollyRing'

interface Turn {
  animationName?: string
  playState: AnimationPlayState
  startTime: number | null
}

const turn = (playState: AnimationPlayState, animationName?: string): Turn => ({ animationName, playState, startTime: 1234.5 })

const documentWith = (turns: Turn[]): Pick<Document, 'getAnimations'> => ({
  getAnimations: () => turns as unknown as Animation[]
})

describe("the clock of Molly's rings", () => {
  it('starts every turning ring at the same moment', () => {
    const turns = [turn('running', 'ml-molly-ring-spin'), turn('running', 'ml-molly-ring-spin')]
    alignRingClocks(documentWith(turns))
    expect(turns.map((t) => t.startTime)).toEqual([0, 0])
  })

  it('leaves a paused ring paused: a start time would set it going', () => {
    const turns = [turn('paused', 'ml-molly-ring-spin'), turn('running', 'ml-molly-ring-spin')]
    alignRingClocks(documentWith(turns))
    expect(turns.map((t) => t.startTime)).toEqual([1234.5, 0])
  })

  // A transition or a script animation has no animationName.
  it('moves no other animation', () => {
    const turns = [turn('running', 'ml-live-pulse'), turn('running')]
    alignRingClocks(documentWith(turns))
    expect(turns.map((t) => t.startTime)).toEqual([1234.5, 1234.5])
  })
})

describe("Molly's ring", () => {
  // jsdom runs no animations: the document reports the ones a browser would.
  const original = document.getAnimations
  afterEach(() => {
    cleanup()
    document.getAnimations = original
  })

  it('is a ring layer and a glow layer that assistive technology skips', () => {
    const { container } = render(<MollyRing />)
    const layers = [...container.querySelectorAll('.ml-molly-layer')]
    expect(layers.map((layer) => layer.className)).toEqual([
      'ml-molly-layer ml-molly-layer--ring',
      'ml-molly-layer ml-molly-layer--glow'
    ])
    expect(layers.every((layer) => layer.getAttribute('aria-hidden') === 'true')).toBe(true)
  })

  it('aligns the rings of the whole document when either layer begins to turn', () => {
    const { container } = render(<MollyRing />)
    for (const layer of container.querySelectorAll('.ml-molly-layer')) {
      const elsewhere = turn('running', 'ml-molly-ring-spin')
      document.getAnimations = () => [elsewhere as unknown as Animation]
      fireEvent.animationStart(layer)
      expect(elsewhere.startTime, layer.className).toBe(0)
    }
  })
})
