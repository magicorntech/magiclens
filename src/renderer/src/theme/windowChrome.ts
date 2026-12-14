/**
 * Keeps the native window chrome in step with the app theme.
 *
 * Windows/Linux draw min/max/close as a window-controls overlay on top of our tab strip;
 * its colors are native, so every theme change has to be pushed to the main process.
 * macOS needs nothing here: the traffic lights sit on the strip and follow the system.
 */
// Node 20 (CI tests) has no global navigator; the renderer always does.
const platform = typeof navigator === 'undefined' ? '' : navigator.platform.toLowerCase()
export const PLATFORM_CLASS = platform.includes('mac')
  ? 'ml-platform-mac'
  : platform.includes('win')
    ? 'ml-platform-win'
    : 'ml-platform-linux'

const HAS_CONTROLS_OVERLAY = PLATFORM_CLASS !== 'ml-platform-mac'

let probe: CanvasRenderingContext2D | null = null
let lastSent = ''

/** Resolves any CSS color (hex, rgb(), color-mix(), named) to the #rrggbb Electron accepts. */
function toHex(color: string, backdrop: string): string | null {
  probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!probe) return null
  probe.clearRect(0, 0, 1, 1)
  // Translucent theme surfaces are composited over the opaque backdrop, like on screen.
  probe.fillStyle = backdrop
  probe.fillRect(0, 0, 1, 1)
  probe.fillStyle = color
  probe.fillRect(0, 0, 1, 1)
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

export function syncWindowChrome(background: string, foreground: string, isDark: boolean): void {
  document.documentElement.classList.add(PLATFORM_CLASS)
  if (!HAS_CONTROLS_OVERLAY) return
  const backdrop = isDark ? '#000000' : '#ffffff'
  const color = toHex(background, backdrop)
  const symbolColor = toHex(foreground, color ?? backdrop)
  if (!color || !symbolColor) return
  const key = `${color}|${symbolColor}`
  if (key === lastSent) return
  lastSent = key
  void window.api?.app?.setTitleBarOverlay?.({ color, symbolColor }).catch(() => {
    lastSent = ''
  })
}
