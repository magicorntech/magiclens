/*
 * Paints the stored theme's background before the app bundle loads, so startup never flashes
 * the wrong theme. Runs as a plain script (the page CSP allows 'self', not inline code).
 * PRESET_PAINT must match theme/themePresets.json (surface.background, text.primary);
 * theme/themeBoot.test.ts checks that.
 */
;(function () {
  var PRESET_PAINT = {
    cloud: ['#F7F8FA', '#0F172A'],
    slate: ['#ECEFF3', '#0F1A2B'],
    lavender: ['#F7F6FC', '#1B1530'],
    midnight: ['#0A1020', '#E7EBF3'],
    graphite: ['#0F0F11', '#EDEDEF'],
    ocean: ['#06171F', '#E2F0F4'],
    dune: ['#F6F3EE', '#1C1917'],
    arctic: ['#F1F6F8', '#0B1F2A'],
    contrast: ['#FFFFFF', '#000000'],
    onyx: ['#000000', '#F5F5F5'],
    forest: ['#050706', '#EEF2F0'],
    plum: ['#140F1E', '#EEE8F7'],
    espresso: ['#15110E', '#F1EAE2'],
    peach: ['#FFF3EA', '#2B1A12'],
    mint: ['#EDF8F2', '#10241B'],
    sky: ['#EDF4FD', '#0E1E33'],
    rose: ['#FDF0F4', '#2A1520'],
    butter: ['#FFF9E8', '#262012'],
    dusk: ['#1E2332', '#E8EBF4']
  }
  var root = document.documentElement
  try {
    var raw = localStorage.getItem('magiclens-theme')
    var state = (raw && JSON.parse(raw).state) || {}
    var mode = state.mode || 'system'
    var dark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    var id = dark ? state.darkScheme : state.lightScheme
    var paint = PRESET_PAINT[id] || PRESET_PAINT[dark ? 'midnight' : 'cloud']
    var custom = id === 'custom' && (dark ? state.customPaletteDark : state.customPaletteLight)
    root.setAttribute('data-theme', dark ? 'dark' : 'light')
    root.style.colorScheme = dark ? 'dark' : 'light'
    root.style.setProperty('--ml-bg-layout', (custom && custom.background) || paint[0])
    root.style.setProperty('--ml-text', paint[1])
  } catch (e) {
    /* Storage unreadable: React applies the default theme a moment later. */
  }
  root.style.backgroundColor = 'var(--ml-bg-layout)'
})()
