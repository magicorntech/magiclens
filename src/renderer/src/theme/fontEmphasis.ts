import {
  UI_EMPHASIS_MAX_WEIGHT,
  UI_FONT_STACKS,
  type UiEmphasisId,
  type UiFontId
} from '@shared/types/uiTypography'
import interLatin from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import interLatinExt from '@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url'
import manropeLatin from '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url'
import manropeLatinExt from '@fontsource-variable/manrope/files/manrope-latin-ext-wght-normal.woff2?url'
import jakartaLatin from '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?url'
import jakartaLatinExt from '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-wght-normal.woff2?url'
import outfitLatin from '@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2?url'
import outfitLatinExt from '@fontsource-variable/outfit/files/outfit-latin-ext-wght-normal.woff2?url'
import soraLatin from '@fontsource-variable/sora/files/sora-latin-wght-normal.woff2?url'
import soraLatinExt from '@fontsource-variable/sora/files/sora-latin-ext-wght-normal.woff2?url'

/*
 * Emphasis cap. The UI asks for 600–700 in hundreds of places; rather than rewrite them, the
 * bundled variable font is registered a second time under CAPPED_FAMILY with a weight range that
 * stops at the cap. A request above the range is clamped to it, so every heavy weight renders at
 * the cap while 400/500 stay as they are. The stack puts CAPPED_FAMILY first only while a cap is
 * on. The native 'system' font can't be re-registered, so it is never capped.
 */
const CAPPED_FAMILY = 'MagicLens UI'

// Same ranges as @fontsource's latin / latin-ext subsets (Turkish needs latin-ext).
const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
const LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF'

const SOURCES: Record<UiFontId, [string, string] | null> = {
  default: [interLatin, interLatinExt],
  manrope: [manropeLatin, manropeLatinExt],
  plusJakartaSans: [jakartaLatin, jakartaLatinExt],
  outfit: [outfitLatin, outfitLatinExt],
  sora: [soraLatin, soraLatinExt],
  system: null
}

function cappedWeight(font: UiFontId, emphasis: UiEmphasisId): number | null {
  return SOURCES[font] ? UI_EMPHASIS_MAX_WEIGHT[emphasis] : null
}

/** The UI font stack for a font and emphasis: the capped copy first when a cap applies. */
export function uiFontStack(font: UiFontId, emphasis: UiEmphasisId): string {
  return cappedWeight(font, emphasis) == null ? UI_FONT_STACKS[font] : `'${CAPPED_FAMILY}', ${UI_FONT_STACKS[font]}`
}

let registered: FontFace[] = []
let registeredKey = ''

/** Register (or drop) the capped copy of the UI font. Cheap to call repeatedly. */
export function applyFontEmphasis(font: UiFontId, emphasis: UiEmphasisId): void {
  const root = document.documentElement
  const cap = cappedWeight(font, emphasis)
  root.dataset.uiEmphasis = cap == null ? 'strong' : emphasis
  const key = cap == null ? '' : `${font}:${cap}`
  if (key === registeredKey) return
  for (const face of registered) document.fonts.delete(face)
  registered = []
  registeredKey = key
  const sources = SOURCES[font]
  if (cap == null || !sources || typeof FontFace === 'undefined') return
  const [latin, latinExt] = sources
  for (const [url, unicodeRange] of [
    [latin, LATIN],
    [latinExt, LATIN_EXT]
  ] as const) {
    const face = new FontFace(CAPPED_FAMILY, `url(${url}) format('woff2-variations')`, {
      weight: `100 ${cap}`,
      style: 'normal',
      display: 'swap',
      unicodeRange
    })
    document.fonts.add(face)
    registered.push(face)
  }
}
