import type { SettingsSection } from '../../stores/settingsUiStore'

/** One thing a search can land on: a setting or a group of settings, with the help text under it. */
export interface SettingsSearchEntry {
  section: SettingsSection
  /** i18n key of the title; also what picks the pane inside the section. */
  key: string
  hintKey?: string
}

export interface SettingsSearchHit {
  section: SettingsSection
  key: string
  title: string
  /** The help text, given only when the words were found there and not in the title. */
  hint: string | null
}

export interface SettingsSearchGroup {
  section: SettingsSection
  hits: SettingsSearchHit[]
}

/** Which Settings section shows the strings of each `settings.<name>` translation group. */
const SECTION_OF_NAMESPACE: Record<string, SettingsSection> = {
  general: 'general',
  language: 'general',
  alerts: 'alerts',
  appearance: 'appearance',
  sparks: 'sparks',
  aiAgent: 'aiAgent',
  display: 'display',
  chromeToolbar: 'display',
  resourceNavOrder: 'display',
  nodesSections: 'display',
  widget: 'widget',
  keyboard: 'keyboard',
  search: 'search',
  portForwarding: 'portForwarding',
  developer: 'developer',
  about: 'about',
  updates: 'about'
}

function flattenStrings(node: unknown, path: string, out: Set<string>): void {
  if (typeof node === 'string') out.add(path)
  else if (node !== null && typeof node === 'object') {
    for (const [name, child] of Object.entries(node)) flattenStrings(child, `${path}.${name}`, out)
  }
}

/** The title a help text belongs to: `fooHint` goes with `foo`, `fooTitle` or `fooLabel`; `hint` with `title`. */
function titleKeyOf(hintKey: string, keys: ReadonlySet<string>): string | null {
  const cut = hintKey.lastIndexOf('.')
  const parent = hintKey.slice(0, cut)
  const name = hintKey.slice(cut + 1)
  const candidates =
    name === 'hint' || name === 'description'
      ? ['title', 'label']
      : name.endsWith('Hint')
        ? [name.slice(0, -4), `${name.slice(0, -4)}Title`, `${name.slice(0, -4)}Label`]
        : []
  for (const candidate of candidates) {
    if (candidate && keys.has(`${parent}.${candidate}`)) return `${parent}.${candidate}`
  }
  return null
}

function hintKeyOf(titleKey: string, keys: ReadonlySet<string>): string | undefined {
  const sectionName = titleKey.match(/^settings\.sections\.(\w+)$/)?.[1]
  const candidates = sectionName
    ? [`settings.sectionHints.${sectionName}`]
    : [`${titleKey}Hint`, titleKey.replace(/(Title|Label)$/, 'Hint'), titleKey.replace(/\.(title|label)$/, '.hint')]
  return candidates.find((candidate) => candidate !== titleKey && keys.has(candidate))
}

/**
 * Everything Settings search can find. `listed` comes first and says where a title belongs;
 * after it, every title in the translations that has a help text is added on its own, so a
 * setting does not have to be listed by hand to be found.
 */
export function buildSettingsIndex(
  settingsTranslations: unknown,
  listed: ReadonlyArray<{ section: SettingsSection; keys: readonly string[] }>
): SettingsSearchEntry[] {
  const keys = new Set<string>()
  flattenStrings(settingsTranslations, 'settings', keys)
  const entries = new Map<string, SettingsSearchEntry>()
  for (const group of listed) {
    for (const key of group.keys) {
      if (!entries.has(key)) entries.set(key, { section: group.section, key, hintKey: hintKeyOf(key, keys) })
    }
  }
  for (const hintKey of keys) {
    const section = SECTION_OF_NAMESPACE[hintKey.split('.')[1]]
    const key = section ? titleKeyOf(hintKey, keys) : null
    if (section && key && !entries.has(key)) entries.set(key, { section, key, hintKey })
  }
  return [...entries.values()]
}

/** Lower case, without accents, and with the Turkish dotless ı as i, so "isik" finds "Işık". */
export function foldSearchText(text: string): string {
  return text
    .toLocaleLowerCase('en')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
}

/**
 * Entries whose title or help text holds every word of the query, in any order. Titles that hold
 * them all come first; the rest keep the order of the index.
 */
export function searchSettings(
  index: readonly SettingsSearchEntry[],
  query: string,
  translate: (key: string) => string,
  limit = 40
): SettingsSearchHit[] {
  const words = foldSearchText(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const inTitle: SettingsSearchHit[] = []
  const inHint: SettingsSearchHit[] = []
  for (const entry of index) {
    const title = translate(entry.key)
    const hint = entry.hintKey ? translate(entry.hintKey) : ''
    const foldedTitle = foldSearchText(title)
    if (words.every((word) => foldedTitle.includes(word))) {
      inTitle.push({ section: entry.section, key: entry.key, title, hint: null })
    } else if (hint) {
      const folded = `${foldedTitle} ${foldSearchText(hint)}`
      if (words.every((word) => folded.includes(word))) {
        inHint.push({ section: entry.section, key: entry.key, title, hint })
      }
    }
  }
  return [...inTitle, ...inHint].slice(0, limit)
}

/** Hits under the section they open, sections in the order of the navigation. */
export function groupSettingsHits(
  hits: readonly SettingsSearchHit[],
  sectionOrder: readonly SettingsSection[]
): SettingsSearchGroup[] {
  return sectionOrder
    .map((section) => ({ section, hits: hits.filter((hit) => hit.section === section) }))
    .filter((group) => group.hits.length > 0)
}
