// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { formatShortcutBinding, shortcutParts } from './keyboardShortcuts'

describe('shortcut labels', () => {
  it('writes the primary modifier as Command on macOS and Ctrl elsewhere', () => {
    expect(formatShortcutBinding({ key: 'k', metaOrCtrl: true }, true)).toBe('⌘K')
    expect(formatShortcutBinding({ key: 'k', metaOrCtrl: true }, false)).toBe('Ctrl+K')
    expect(shortcutParts({ key: 'k', metaOrCtrl: true, shift: true }, true)).toEqual(['⌘', '⇧', 'K'])
  })

  it('writes a Tab shortcut with Control on macOS, where Command+Tab belongs to the system', () => {
    expect(formatShortcutBinding({ key: 'tab', metaOrCtrl: true }, true)).toBe('⌃Tab')
    expect(formatShortcutBinding({ key: 'tab', metaOrCtrl: true, shift: true }, true)).toBe('⌃⇧Tab')
    expect(shortcutParts({ key: 'tab', metaOrCtrl: true }, true)[0]).toBe('⌃')
    expect(formatShortcutBinding({ key: 'tab', metaOrCtrl: true }, false)).toBe('Ctrl+Tab')
  })
})
