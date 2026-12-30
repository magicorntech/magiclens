// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { en } from '../../i18n/locales/en'
import { tr } from '../../i18n/locales/tr'
import { SETTINGS_SEARCH } from './settingsSearchCatalog'
import {
  buildSettingsIndex,
  foldSearchText,
  groupSettingsHits,
  searchSettings,
  type SettingsSearchEntry
} from './settingsSearch'

const tree = {
  sections: { display: 'Display' },
  sectionHints: { display: 'Where details open.' },
  display: {
    detailsTitle: 'Resource details',
    detailsHint: 'Open in a drawer or a tab.',
    detailMaskBlur: 'Blur background behind details',
    detailMaskBlurHint: 'Blur the list behind an open drawer.',
    placementDrawer: 'Right drawer',
    saveFailed: 'Could not save'
  },
  language: { title: 'Language', hint: 'The language of the app.' },
  panes: { layout: 'Layout', layoutHint: 'Not a setting' }
}

function lookup(source: unknown): (key: string) => string {
  return (key) => {
    let node: unknown = { settings: source }
    for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part]
    return typeof node === 'string' ? node : key
  }
}

describe('buildSettingsIndex', () => {
  const index = buildSettingsIndex(tree, [{ section: 'display', keys: ['settings.sections.display'] }])
  const byKey = Object.fromEntries(index.map((entry) => [entry.key, entry]))

  it('keeps what is listed, with the help text that goes with it', () => {
    expect(index[0]).toEqual({
      section: 'display',
      key: 'settings.sections.display',
      hintKey: 'settings.sectionHints.display'
    })
  })

  it('adds every title that has a help text, under the section of its group', () => {
    expect(byKey['settings.display.detailMaskBlur']).toEqual({
      section: 'display',
      key: 'settings.display.detailMaskBlur',
      hintKey: 'settings.display.detailMaskBlurHint'
    })
    expect(byKey['settings.display.detailsTitle'].hintKey).toBe('settings.display.detailsHint')
    expect(byKey['settings.language.title']).toEqual({
      section: 'general',
      key: 'settings.language.title',
      hintKey: 'settings.language.hint'
    })
  })

  it('leaves out option labels, messages and groups that belong to no section', () => {
    expect(byKey['settings.display.placementDrawer']).toBeUndefined()
    expect(byKey['settings.display.saveFailed']).toBeUndefined()
    expect(byKey['settings.panes.layout']).toBeUndefined()
  })
})

describe('searchSettings', () => {
  const index = buildSettingsIndex(tree, [{ section: 'display', keys: ['settings.sections.display'] }])
  const t = lookup(tree)
  const keys = (query: string): string[] => searchSettings(index, query, t).map((hit) => hit.key)

  it('finds nothing for an empty query', () => {
    expect(keys('  ')).toEqual([])
  })

  it('matches every word, in any order and any case', () => {
    expect(keys('DETAILS blur')).toEqual(['settings.display.detailMaskBlur'])
    expect(keys('blur nothing')).toEqual([])
  })

  it('puts titles first and gives the help text only when the match is in it', () => {
    const hits = searchSettings(index, 'drawer', t)
    expect(hits.map((hit) => hit.key)).toEqual(['settings.display.detailsTitle', 'settings.display.detailMaskBlur'])
    expect(hits[0].hint).toBe('Open in a drawer or a tab.')
    expect(searchSettings(index, 'resource', t)[0].hint).toBeNull()
  })

  it('stops at the limit', () => {
    expect(searchSettings(index, 'e', t, 2)).toHaveLength(2)
  })

  it('ignores accents and the Turkish dotless i', () => {
    expect(foldSearchText('Işık Çözünürlüğü İÇİN')).toBe('isik cozunurlugu icin')
    const one: SettingsSearchEntry[] = [{ section: 'appearance', key: 'k' }]
    expect(searchSettings(one, 'isik', () => 'Işık teması')).toHaveLength(1)
    expect(searchSettings(one, 'IŞIK', () => 'Işık teması')).toHaveLength(1)
  })
})

describe('groupSettingsHits', () => {
  it('groups hits by section in the order of the navigation and drops empty sections', () => {
    const hit = (section: SettingsSearchEntry['section'], key: string) => ({ section, key, title: key, hint: null })
    const groups = groupSettingsHits([hit('display', 'a'), hit('general', 'b'), hit('display', 'c')], [
      'general',
      'appearance',
      'display'
    ])
    expect(groups.map((group) => [group.section, group.hits.map((h) => h.key)])).toEqual([
      ['general', ['b']],
      ['display', ['a', 'c']]
    ])
  })
})

describe('the real settings', () => {
  const index = buildSettingsIndex(en.settings, SETTINGS_SEARCH)
  const english = lookup(en.settings)

  it('lists only keys that exist', () => {
    const missing = SETTINGS_SEARCH.flatMap((group) => group.keys).filter((key) => english(key) === key)
    expect(missing).toEqual([])
  })

  it('finds a setting nobody listed by hand: the blur behind an open detail drawer', () => {
    const listed = new Set(SETTINGS_SEARCH.flatMap((group) => group.keys))
    expect(listed.has('settings.display.detailMaskBlur')).toBe(false)
    const hit = searchSettings(index, 'blur', english).find((h) => h.key === 'settings.display.detailMaskBlur')
    expect(hit?.section).toBe('display')
  })

  it('holds each title once and far more than the hand list', () => {
    const keys = index.map((entry) => entry.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys.length).toBeGreaterThan(SETTINGS_SEARCH.flatMap((group) => group.keys).length + 30)
  })

  it('searches the language on screen', () => {
    const turkish = (key: string): string => {
      const text = lookup(tr.settings)(key)
      return text === key ? english(key) : text
    }
    expect(searchSettings(index, 'koyu TEMA', turkish).some((hit) => hit.section === 'appearance')).toBe(true)
  })
})
