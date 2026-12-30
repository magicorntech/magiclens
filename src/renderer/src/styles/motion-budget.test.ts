import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Guards the motion budget (motion-budget.css) where it can be read from the stylesheets:
 * what a looping animation changes decides whether an idle window costs anything. A loop over
 * `transform` or `opacity` runs on the compositor. A loop over anything else restyles and
 * repaints on the main thread for every frame, for as long as the window is in front.
 *
 * Measured on Molly's colour ring, which turned through a registered custom property: an idle
 * window gave it 270 ms of main thread a second (120 style passes) and, renderer and GPU
 * process together, 86 % of a core. Turned by `transform` in 30 steps a second it takes none
 * of the main thread and 20 % (ROADMAP.md, "P0 düzeltmeleri").
 */

const RENDERER_SRC = resolve(__dirname, '..')

/** Properties the compositor animates without style or paint work. */
const COMPOSITOR_ONLY = new Set(['transform', 'opacity', 'rotate', 'scale', 'translate'])

/**
 * Loops that repaint and were here before this test. Each belongs to a state that means
 * "something is happening" (a loading skeleton, a live topology edge). Do not add to this list:
 * rebuild the effect on `transform` / `opacity` instead.
 */
const REPAINTING_LOOPS_KNOWN = new Set([
  'ml-live-pulse',
  'ml-shimmer',
  'ml-topo-flow',
  'ml-topo-live-pulse',
  'ml-topo-pulse'
])

interface Keyframes {
  file: string
  properties: string[]
}

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return cssFiles(path)
    return path.endsWith('.css') ? [path] : []
  })
}

function readStylesheets(): { keyframes: Map<string, Keyframes>; loopingNames: Set<string> } {
  const keyframes = new Map<string, Keyframes>()
  const animationValues: string[] = []
  for (const path of cssFiles(RENDERER_SRC)) {
    const css = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const match of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
      const start = match.index + match[0].length
      let end = start
      for (let depth = 1; end < css.length && depth > 0; end += 1) {
        if (css[end] === '{') depth += 1
        else if (css[end] === '}') depth -= 1
      }
      const body = css.slice(start, end - 1)
      const properties = new Set([...body.matchAll(/(?:^|[;{])\s*([\w-]+)\s*:/g)].map((m) => m[1]))
      keyframes.set(match[1], { file: relative(RENDERER_SRC, path), properties: [...properties] })
    }
    for (const match of css.matchAll(/[;{\s]animation(-name)?\s*:\s*([^;}]+)/g)) {
      // A bare `animation-name` swaps the keyframes of a shorthand declared elsewhere, which may
      // loop, so it is counted as a loop. A shorthand counts when it says `infinite`.
      for (const part of match[2].split(',')) {
        if (match[1] || /\binfinite\b/.test(part)) animationValues.push(part)
      }
    }
  }
  const loopingNames = new Set<string>()
  for (const value of animationValues) {
    for (const token of value.trim().split(/\s+/)) {
      if (keyframes.has(token)) loopingNames.add(token)
    }
  }
  return { keyframes, loopingNames }
}

/** Steps a second of Molly's ring: see the header of components/Layout/aiAssistant.css. */
const RING_STEPS_PER_SECOND = 30

interface RingTiming {
  file: string
  /** Seconds a turn takes. */
  turn: number
  /** Step count of the shorthand that starts the turn. */
  ringSteps: number
  /** Every step count the file gives a ring layer: the ring's and the glow's. */
  layerSteps: number[]
}

function readRingTimings(): RingTiming[] {
  return cssFiles(RENDERER_SRC).flatMap((path) => {
    const css = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const rules = [...css.matchAll(/([^{}]*\.ml-molly-layer[^{}]*)\{([^{}]*)\}/g)].map((m) => m[2])
    const start = rules.map((body) => /animation\s*:\s*ml-molly-ring-spin\s+([\d.]+)s\s+([^;]+)/.exec(body)).find(Boolean)
    if (!start) return []
    const steps = /^steps\((\d+)\)/.exec(start[2].trim())
    return [
      {
        file: relative(RENDERER_SRC, path),
        turn: Number(start[1]),
        ringSteps: steps ? Number(steps[1]) : Number.NaN,
        layerSteps: rules.flatMap((body) => [...body.matchAll(/steps\((\d+)\)/g)].map((m) => Number(m[1])))
      }
    ]
  })
}

describe('motion budget of the stylesheets', () => {
  const { keyframes, loopingNames } = readStylesheets()

  it('finds the stylesheets and their loops', () => {
    expect(keyframes.size).toBeGreaterThan(20)
    expect(loopingNames.size).toBeGreaterThan(10)
  })

  // Custom properties count as repainting too: each frame of one is a style pass. (A keyframe
  // that follows a scroll timeline instead of the clock is not a loop and is not checked.)
  it('loops only over transform and opacity', () => {
    const offenders = [...loopingNames]
      .filter((name) => !REPAINTING_LOOPS_KNOWN.has(name))
      .flatMap((name) => {
        const frames = keyframes.get(name) as Keyframes
        const repainting = frames.properties.filter((property) => !COMPOSITOR_ONLY.has(property))
        return repainting.length > 0 ? [`${name} (${frames.file}): ${repainting.join(', ')}`] : []
      })
    expect(offenders).toEqual([])
  })

  it("turns Molly's colour ring by transform alone", () => {
    expect(loopingNames.has('ml-molly-ring-spin')).toBe(true)
    expect(keyframes.get('ml-molly-ring-spin')?.properties).toEqual(['transform'])
  })

  // A ring that turns on every refresh has the window composited 120 times a second, and rings
  // whose steps are not multiples of one interval step in different frames.
  it("turns Molly's rings in steps that fall in the same frames", () => {
    const timings = readRingTimings()
    expect(timings.map((timing) => timing.file).sort()).toEqual([
      'components/Layout/aiAssistant.css',
      // Quick actions: the + button's ring turns all the time, the menu's while it is open.
      'styles/global.css',
      'styles/sidebar-workspaces.css'
    ])
    for (const timing of timings) {
      const stepsATurn = timing.turn * RING_STEPS_PER_SECOND
      expect(timing.ringSteps, timing.file).toBe(stepsATurn)
      expect(timing.layerSteps.length, timing.file).toBeGreaterThan(1)
      for (const steps of timing.layerSteps) expect(stepsATurn % steps, `${timing.file}: steps(${steps})`).toBe(0)
    }
  })
})
