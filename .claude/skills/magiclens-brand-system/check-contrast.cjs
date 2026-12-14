// Checks WCAG 2.2 contrast for every preset in the app's theme file. Run from the repo root:
//   node .claude/skills/magiclens-brand-system/check-contrast.cjs
const { themes } = require('../../../src/renderer/src/theme/themePresets.json')
const lum = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] }
const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
let fails = 0
for (const [id, t] of Object.entries(themes)) {
  const s = t.surface, x = t.text, checks = []
  for (const bg of ['background', 'backgroundSecondary', 'sidebar', 'surface', 'surfaceHover', 'surfaceSelected']) {
    checks.push([`text.primary/${bg}`, x.primary, s[bg], 4.5], [`text.secondary/${bg}`, x.secondary, s[bg], 4.5], [`text.muted/${bg}`, x.muted, s[bg], 4.5])
  }
  for (const k of ['primary', 'primaryHover', 'primaryActive']) checks.push([`onPrimary/brand.${k}`, t.brand.onPrimary, t.brand[k], 4.5])
  checks.push(['brand.primary/surface', t.brand.primary, s.surface, 4.5], ['brand.primary/surfaceSelected', t.brand.primary, s.surfaceSelected, 4.5])
  checks.push(['border.strong/surface', t.border.strong, s.surface, 3], ['focusRing/background', t.interactive.focusRing, s.background, 3], ['focusRing/surface', t.interactive.focusRing, s.surface, 3])
  for (const [k, v] of Object.entries(t.semantic)) checks.push([`${k}.fg/${k}.bg`, v.fg, v.bg, 4.5], [`${k}.fg/surface`, v.fg, s.surface, 4.5], [`${k}.solid/surface`, v.solid, s.surface, 3])
  // Series marks under 3:1 are a warning, not a failure (dataviz rule): the chart must then carry
  // relief - legend, tooltip values or a table view. Every MagicLens chart has legend + tooltip.
  const warns = t.chart.series.map((c, i) => [`chart.${i + 1}/surface`, c, s.surface, 3]).filter(([, a, b, min]) => cr(a, b) < min)
  checks.push(['chart.axis/surface', t.chart.axis, s.surface, 4.5], ['tooltip', t.chart.tooltipFg, t.chart.tooltipBg, 4.5])
  const bad = checks.filter(([, a, b, min]) => cr(a, b) < min)
  fails += bad.length
  console.log(`${t.name}: ${checks.length - bad.length}/${checks.length} pass`)
  for (const [n, a, b, min] of bad) console.log(`  FAIL ${n} ${cr(a, b).toFixed(2)} < ${min}`)
  for (const [n, a, b, min] of warns) console.log(`  warn ${n} ${cr(a, b).toFixed(2)} < ${min} (needs legend/tooltip relief)`)
}
process.exit(fails ? 1 : 0)
