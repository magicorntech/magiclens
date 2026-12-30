/*
 * Paints the stored theme's background before the app bundle loads, so startup never flashes
 * the wrong theme. Runs as a plain script (the page CSP allows 'self', not inline code).
 * PRESET_PAINT must match theme/themePresets.json (surface.background, text.primary);
 * theme/themeBoot.test.ts checks that.
 */
;(function () {
  var PRESET_PAINT = {
    cloud: ['#EAEDF1', '#10171F'],
    slate: ['#E7EEF5', '#0C1722'],
    arctic: ['#E4EFF2', '#05191E'],
    contrast: ['#EBEBEB', '#000000'],
    dune: ['#F3ECE1', '#1F1405'],
    lavender: ['#EAE7F6', '#171225'],
    peach: ['#F6E6DC', '#241104'],
    mint: ['#DEEEE6', '#031B12'],
    sky: ['#DFEBF6', '#061826'],
    rose: ['#F5E4EA', '#230E17'],
    butter: ['#F1E9D5', '#1D1500'],
    midnight: ['#080F1C', '#E6EBF6'],
    graphite: ['#101012', '#EAEBEC'],
    onyx: ['#060606', '#EBEBEB'],
    forest: ['#09100C', '#E7EDE9'],
    ocean: ['#01131A', '#E1EEF2'],
    dusk: ['#171B26', '#E8EBF3'],
    plum: ['#140D1B', '#EDE9F3'],
    espresso: ['#160F09', '#EFEAE6']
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
  // Liquid Glass (theme/windowGlass.ts keeps this copy of the setting): the look on every
  // platform, a see-through frame on macOS only.
  var seeThrough = false
  try {
    var glass = JSON.parse(localStorage.getItem('magiclens-window-glass') || 'null')
    if (glass && (glass.strength === 'opaque' || glass.strength === 'regular' || glass.strength === 'clear')) {
      root.setAttribute('data-glass', glass.strength)
    }
    if (glass && glass.transparency > 0 && glass.transparency <= 15 && /mac/i.test(navigator.platform)) {
      seeThrough = true
      root.setAttribute('data-window-glass', 'native')
      root.setAttribute('data-window-blur', glass.blur === false ? 'off' : 'on')
      root.style.setProperty('--ml-window-opacity', 100 - glass.transparency + '%')
    }
  } catch (e) {
    /* No readable setting: the frame paints solid. */
  }
  root.style.backgroundColor = seeThrough ? 'transparent' : 'var(--ml-bg-layout)'
})()
