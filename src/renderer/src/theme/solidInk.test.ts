import { describe, expect, it } from 'vitest'
import { buildAntdTheme } from './buildTheme'
import { contrastRatio } from './colorUtils'
import type { ColorSchemeId } from './schemes'

const THEMES: Array<[ColorSchemeId, boolean]> = [
  ['cloud', false],
  ['slate', false],
  ['lavender', false],
  ['midnight', true],
  ['graphite', true],
  ['ocean', true]
]

describe('text on solid fills', () => {
  it.each(THEMES)('%s: tooltip, badge and primary text stay readable', (id, dark) => {
    const tok = buildAntdTheme(dark, id).token as Record<string, string>
    const comp = buildAntdTheme(dark, id).components as Record<string, Record<string, string>>
    expect(contrastRatio(tok.colorTextLightSolid, tok.colorBgSpotlight)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(comp.Badge.colorTextLightSolid, tok.colorError)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(comp.Button.primaryColor, tok.colorPrimary)).toBeGreaterThanOrEqual(4.5)
  })
})
