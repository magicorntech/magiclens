import { shell } from 'electron'
import { normalizeExternalUrl } from './urlPolicy'

/**
 * The only way a URL that came from a page reaches `shell.openExternal`. Resolves false when the
 * URL is refused (anything but http/https), so callers can report it.
 */
export async function openExternalUrl(url: unknown): Promise<boolean> {
  const target = normalizeExternalUrl(url)
  if (!target) return false
  await shell.openExternal(target)
  return true
}

/** `setWindowOpenHandler` result for every window: never a new app window, web links go to the browser. */
export function denyAndOpenExternally(url: string): { action: 'deny' } {
  void openExternalUrl(url)
    .then((opened) => {
      if (!opened) console.warn('[security] refused to open a non-web URL from a page')
    })
    .catch((err) => console.warn('[security] openExternal failed:', err))
  return { action: 'deny' }
}
