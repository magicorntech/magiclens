import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { THEME_PRESETS } from './presets'

describe('theme-boot.js', () => {
  it('paints the same background and text as each preset', () => {
    const src = readFileSync(resolve(__dirname, '../../public/theme-boot.js'), 'utf8')
    for (const [id, preset] of Object.entries(THEME_PRESETS)) {
      expect(src).toContain(`${id}: ['${preset.surface.background}', '${preset.text.primary}']`)
    }
  })
})
