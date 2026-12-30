export type ShortcutActionId =
  | 'globalSearch'
  | 'toggleSplitView'
  | 'goToClusters'
  | 'toggleSidebar'
  | 'openSettings'
  | 'nextClusterTab'
  | 'prevClusterTab'
  | 'reopenClusterTab'

export interface ShortcutBinding {
  /** Lowercase key from KeyboardEvent.key (e.g. "k", "\\", ",", "arrowleft") */
  key: string
  metaOrCtrl: boolean
  shift?: boolean
  alt?: boolean
}

export type KeyboardShortcuts = Record<ShortcutActionId, ShortcutBinding>

export const SHORTCUT_ACTION_META: Record<
  ShortcutActionId,
  { label: string; description: string }
> = {
  globalSearch: {
    label: 'Global search',
    description: 'Open or close the cluster / resource search palette'
  },
  toggleSplitView: {
    label: 'Toggle split view',
    description: 'Compare two cluster tabs side by side'
  },
  goToClusters: {
    label: 'Go to clusters',
    description: 'Open the clusters list'
  },
  toggleSidebar: {
    label: 'Toggle sidebar',
    description: 'Collapse or expand the left sidebar'
  },
  openSettings: {
    label: 'Open settings',
    description: 'Open the settings window'
  },
  nextClusterTab: {
    label: 'Next cluster tab',
    description: 'Switch to the cluster tab on the right'
  },
  prevClusterTab: {
    label: 'Previous cluster tab',
    description: 'Switch to the cluster tab on the left'
  },
  reopenClusterTab: {
    label: 'Reopen closed tab',
    description: 'Bring back the cluster tab you closed last'
  }
}

export const defaultKeyboardShortcuts: KeyboardShortcuts = {
  globalSearch: { key: 'k', metaOrCtrl: true },
  toggleSplitView: { key: '\\', metaOrCtrl: true },
  goToClusters: { key: '1', metaOrCtrl: true },
  toggleSidebar: { key: 'b', metaOrCtrl: true },
  openSettings: { key: ',', metaOrCtrl: true },
  nextClusterTab: { key: 'tab', metaOrCtrl: true },
  prevClusterTab: { key: 'tab', metaOrCtrl: true, shift: true },
  reopenClusterTab: { key: 't', metaOrCtrl: true, shift: true }
}

export function normalizeKeyboardShortcuts(
  partial?: Partial<KeyboardShortcuts> | null
): KeyboardShortcuts {
  const next: KeyboardShortcuts = { ...defaultKeyboardShortcuts }
  // Only known actions — bindings for removed actions (e.g. the old VPN page) are dropped.
  for (const id of Object.keys(next) as ShortcutActionId[]) {
    const binding = partial?.[id]
    if (binding) next[id] = binding
  }
  return next
}

export function normalizeShortcutKey(key: string): string {
  if (key === ' ') return 'space'
  return key.length === 1 ? key.toLowerCase() : key.toLowerCase()
}

export interface ShortcutKeyboardEventLike {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
}

export function bindingFromKeyboardEvent(event: ShortcutKeyboardEventLike): ShortcutBinding | null {
  const key = normalizeShortcutKey(event.key)
  if (key === 'escape' || key === 'shift' || key === 'control' || key === 'meta' || key === 'alt') {
    return null
  }
  const metaOrCtrl = event.metaKey || event.ctrlKey
  // Require at least a modifier for letter/digit shortcuts to avoid stealing typing
  if (!metaOrCtrl && !event.altKey && /^[a-z0-9]$/.test(key)) {
    return null
  }
  return {
    key,
    metaOrCtrl,
    shift: event.shiftKey || undefined,
    alt: event.altKey || undefined
  }
}

export function matchesShortcut(event: ShortcutKeyboardEventLike, binding: ShortcutBinding): boolean {
  const key = normalizeShortcutKey(event.key)
  if (key !== binding.key) return false
  const metaOrCtrl = event.metaKey || event.ctrlKey
  if (!!binding.metaOrCtrl !== metaOrCtrl) return false
  if (!!binding.shift !== event.shiftKey) return false
  if (!!binding.alt !== event.altKey) return false
  return true
}

export function bindingsEqual(a: ShortcutBinding, b: ShortcutBinding): boolean {
  return (
    a.key === b.key &&
    !!a.metaOrCtrl === !!b.metaOrCtrl &&
    !!a.shift === !!b.shift &&
    !!a.alt === !!b.alt
  )
}

/**
 * The label of the "Cmd or Ctrl" modifier. macOS keeps ⌘Tab for its app switcher, so a Tab
 * shortcut only ever reaches the app with Control there, and that is what the hint has to say.
 */
function primaryModifierLabel(binding: ShortcutBinding, isMac: boolean): string {
  if (!isMac) return 'Ctrl'
  return binding.key.toLowerCase() === 'tab' ? '⌃' : '⌘'
}

export function formatShortcutBinding(binding: ShortcutBinding, isMac = false): string {
  const parts: string[] = []
  if (binding.metaOrCtrl) parts.push(primaryModifierLabel(binding, isMac))
  if (binding.alt) parts.push(isMac ? '⌥' : 'Alt')
  if (binding.shift) parts.push(isMac ? '⇧' : 'Shift')
  const keyLabel =
    binding.key === ' ' || binding.key === 'space'
      ? 'Space'
      : binding.key === '\\'
        ? '\\'
        : binding.key === ','
          ? ','
          : binding.key.length === 1
            ? binding.key.toUpperCase()
            : binding.key.charAt(0).toUpperCase() + binding.key.slice(1)
  parts.push(keyLabel)
  return isMac ? parts.join('') : parts.join('+')
}

/** Compact kbd chips for UI (Mac-style glyphs when isMac). */
export function shortcutParts(binding: ShortcutBinding, isMac = false): string[] {
  const parts: string[] = []
  if (binding.metaOrCtrl) parts.push(primaryModifierLabel(binding, isMac))
  if (binding.alt) parts.push(isMac ? '⌥' : 'Alt')
  if (binding.shift) parts.push(isMac ? '⇧' : 'Shift')
  parts.push(
    binding.key === 'space'
      ? 'Space'
      : binding.key.length === 1
        ? binding.key.toUpperCase()
        : binding.key.charAt(0).toUpperCase() + binding.key.slice(1)
  )
  return parts
}
