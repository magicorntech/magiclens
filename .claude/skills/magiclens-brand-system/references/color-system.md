# MagicLens Color System

Source of truth: `src/renderer/src/theme/themePresets.json` (read by the app through
`theme/presets.ts` and by `check-contrast.cjs`). This document explains it; if the two ever
disagree, the JSON wins and the value tables at the end are regenerated from it.

## Principles
1. **Neutral first.** About 90% of any screen is surface, text and border. Color is for meaning.
2. **Four jobs for color, no fifth:** brand (primary action, selection, focus), status
   (semantic), data (chart series), and nothing else. No decorative tints, gradients or glows.
3. **Status means the same thing in every theme.** A theme may shift hue and lightness for
   contrast, but success stays green, warning amber, danger red, info blue, neutral gray.
4. **Every pairing is measured.** `check-contrast.cjs` runs 51 WCAG 2.2 checks per theme.
   Body text 4.5:1, large text and UI parts (borders of inputs, focus ring, chart marks) 3:1.
5. **Never color alone.** Status needs a label; series need a legend or direct label; errors
   need text.

## Presets

| Preset | Family | Character | Use |
|---|---|---|---|
| **Cloud** (default light) | light | Cool white, Lens Blue `#2563EB` | Default; maximum legibility |
| **Slate** | light | Gray paper, deeper blue | Bright rooms, lower glare |
| **Lavender** | light | Soft violet, violet accent `#6741D9` | Only hue-shifted accent; semantics unchanged |
| **Midnight** (default dark) | dark | Navy from the app icon, light Lens Blue | Default dark |
| **Graphite** | dark | Neutral charcoal, no blue cast | Users who want color only for status |
| **Ocean** | dark | Teal-blue, cyan accent `#2CC0E8` | Night shifts, lower-contrast background |

The user picks one light and one dark preset; `mode` (`light` / `dark` / `system`) picks which
is active. Defaults: `cloud` + `midnight` + `system`.

## Token structure
Every preset has exactly these groups and keys. Adding a key means adding it to every preset and to
the contrast script.

| Group | Keys | Meaning |
|---|---|---|
| `brand` | `primary`, `primaryHover`, `primaryActive`, `onPrimary`, `secondary`, `accent`, `focus` | Primary buttons, links, selected nav, focus. `onPrimary` is text on a primary fill. `secondary`/`accent` are for rare secondary emphasis (e.g. a second highlighted link), never status |
| `surface` | `background`, `backgroundSecondary`, `sidebar`, `header`, `surface`, `surfaceHover`, `surfaceActive`, `surfaceElevated`, `surfaceOverlay`, `surfaceSelected` | Layer stack, from app background to selected row |
| `text` | `primary`, `secondary`, `muted`, `disabled`, `inverse` | `muted` still passes 4.5:1 on every surface; `disabled` is exempt and must not carry information |
| `border` | `default`, `subtle`, `strong`, `focus` | `subtle` for dividers inside a surface; `strong` (3:1) for input outlines and checkboxes |
| `interactive` | `hover`, `active`, `selected`, `focusRing`, `disabled` | Translucent overlays for hover/press on any surface; `selected` is opaque |
| `semantic.{success,warning,danger,info,neutral}` | `fg`, `bg`, `border`, `solid`, `solidHover` | `fg` on `bg` for badges and banners; `solid` for dots, icons, progress fills and threshold lines |
| `chart` | `series[0..7]`, `grid`, `axis`, `tooltipBg`, `tooltipFg` | Data colors, see below |

### Surface stack (back to front)
`background` (window) → `sidebar` / `header` → `surface` (panels, tables, cards) →
`surfaceElevated` (popovers, dropdowns, modals) with `surfaceOverlay` behind modals.
Rows and items: rest = `surface`, hover = `surfaceHover`, pressed = `surfaceActive`,
selected = `surfaceSelected` with a 2 px `brand.primary` left indicator in lists and nav.

The current UI separates layers by background contrast, with `lineWidth: 0` and no shadows.
Keep that: borders appear on inputs (`border.strong`), table header bottoms and split panes
(`border.default`), and nowhere decorative.

## Kubernetes status mapping
One mapping for the whole app, implemented once in `components/ui/StatusBadge.tsx`.

| Semantic | Kubernetes states |
|---|---|
| `success` | Running, Ready, Active, Succeeded, Completed, Bound, Available, Deployed, Healthy, Synced |
| `warning` | Warning, Degraded, Progressing too long (stuck rollout), OutOfSync, Evicted, MemoryPressure, DiskPressure, PIDPressure, NotReady with Unknown reason, Suspended |
| `danger` | Failed, Error, CrashLoopBackOff, ImagePullBackOff, ErrImagePull, OOMKilled, CreateContainerConfigError, NotReady, Lost, Critical |
| `info` | Pending, ContainerCreating, PodInitializing, Progressing, Creating, Scheduling, Updating |
| `neutral` | Unknown, Terminating (with `warning.solid` dot), Uninstalled, Completed jobs in history, Paused, cordoned/SchedulingDisabled |

Notes:
- **Pending is info (blue), not warning.** It is a normal transitional state. It becomes
  `warning` only when the app knows it is stuck (e.g. a `FailedScheduling` event or a threshold
  the user sees).
- **Unknown is neutral (gray).** Painting it amber claims a problem the app cannot prove.
- **Terminating is neutral** text and background with a `warning.solid` dot: it is in progress
  and usually fine, but it is worth noticing if it lasts.
- **CrashLoopBackOff is danger.** The separate orange variant (`--ml-status-orange-*`) goes away.

### StatusBadge: current vs required (fix in code)
| State | Today (`statusTextToVariant`) | Required |
|---|---|---|
| Pending / Progress / Waiting | `pending` = warning colors (amber) | `info` (blue) |
| Unknown | `warning` (amber) | `neutral` (gray) |
| Terminating | `warning` (amber) | `neutral` + warning dot |
| CrashLoopBackOff | `crashloop` = orange | `danger` |
| `antColorToVariant('gold' / 'orange')` | `pending` | `warning` |

When editing `statusTextToVariant`, keep specific checks before generic ones: `imagepull` and
`crashloop` must be matched before the generic `includes('error')` / `includes('fail')`.

## Chart colors
- **Color follows the entity, never the metric or rank.** On a page, a node (or pod, or
  container) keeps one series color in every chart; the metric is named by the chart title and
  axis. Example: Nodes page, `NodesFleetCharts.tsx` builds one node → color map and passes it
  to all three charts. Featured entities are colored in name order, so a refresh that reorders
  usage does not repaint them.
- Slots are taken in fixed order `chart.series[0..7]`, never cycled. More than 8 entities:
  show the busiest 8 and say so in the hint ("Busiest 8 of 11 nodes"), or use a table.
- **No green or red series.** Those mean status. Light: blue, orange, aqua, amber, pink, brown,
  violet, cyan (Lavender starts with violet). Dark: the same hues, one step lighter.
- The palettes are validated with the dataviz checker (lightness band, chroma, adjacent-pair
  colorblind separation, normal-vision floor) against each theme's surface. Light-theme slots
  2–5 sit under 3:1 against white, which that method allows only with relief: every chart
  carries a legend and tooltip values. Re-run the checker before changing any slot.
- One-series bar charts (`components/ui/chart/BarRows.tsx`) use a single slot; status bars
  pass status solids per bar. Finding severity uses `ChartTheme.severity` (danger → warning →
  neutral), never series slots.
- Thresholds and limits: dashed 1 px line in `semantic.warning.solid` / `semantic.danger.solid`
  with a text label ("Limit 2 CPU"). Requests: dashed `text.muted`.
- Gridlines `chart.grid`, axis labels `chart.axis` (11 px, tabular numbers), tooltip
  `chart.tooltipBg` / `chart.tooltipFg` (tooltips are inverted: dark on light themes, light on
  dark themes).
- Area fills: the series color at 12% (light) / 18% (dark) alpha, line at full color.
- Area fills only under a single series (12% alpha); stacked or overlapping areas are not used.

## Mapping to code

### CSS variables (`syncDocumentTheme` in `theme/buildTheme.ts`)
Existing variable names stay so the 17k lines of CSS keep working; their values come from the
preset. New variables are marked **new**.

| Variable | Token |
|---|---|
| `--ml-primary` / `--ml-primary-hover` | `brand.primary` / `brand.primaryHover` |
| `--ml-primary-active` **new**, `--ml-on-primary` **new** | `brand.primaryActive`, `brand.onPrimary` |
| `--ml-focus-ring` **new** | `interactive.focusRing` |
| `--ml-bg-layout` | `surface.background` |
| `--ml-bg-secondary` **new** | `surface.backgroundSecondary` |
| `--ml-bg-container`, `--ml-panel-bg` | `surface.surface` |
| `--ml-bg-elevated`, `--ml-bg-spotlight` | `surface.surfaceElevated` |
| `--ml-bg-hover` **new**, `--ml-bg-active` **new** | `surface.surfaceHover`, `surface.surfaceActive` |
| `--ml-overlay` **new** | `surface.surfaceOverlay` |
| `--ml-sidebar-bg`, `--ml-resource-sider-bg` | `surface.sidebar` |
| `--ml-text`, `--ml-sidebar-text` | `text.primary` |
| `--ml-text-secondary`, `--ml-sidebar-muted` | `text.secondary` |
| `--ml-text-tertiary`, `--ml-sidebar-subtle` | `text.muted` |
| `--ml-text-disabled` **new**, `--ml-text-inverse` **new** | `text.disabled`, `text.inverse` |
| `--ml-border` | `border.default` |
| `--ml-border-secondary`, `--ml-sidebar-divider`, `--ml-glass-border` | `border.subtle` |
| `--ml-border-strong` **new** | `border.strong` |
| `--ml-sidebar-hover` / `--ml-sidebar-active` | `interactive.hover` / `interactive.active` |
| `--ml-selection-bg` | `interactive.selected` |
| `--ml-success`, `--ml-warning`, `--ml-error`, `--ml-info` | `semantic.{success,warning,danger,info}.solid` |
| `--ml-status-{success,warning,danger,info,neutral}-{fg,bg}` | `semantic.*.fg` / `semantic.*.bg` |
| `--ml-status-*-border` **new**, `--ml-status-neutral-solid` **new** | `semantic.*.border`, `semantic.neutral.solid` |
| `--ml-chart-1` … `--ml-chart-8` **new** | `chart.series[0..7]` |
| `--ml-chart-grid`, `--ml-chart-axis`, `--ml-chart-tooltip-bg`, `--ml-chart-tooltip-fg` **new** | `chart.*` |
| `--ml-status-orange-*` | **removed**, use danger |
| `--ml-terminal-bg` / `-fg` / `-muted` | Dark presets: `surface.background` / `text.primary` / `text.muted`. Light presets: the Midnight values (terminals stay dark) |

Note: antd `Table.rowHoverBg` uses `selectionBg` today, so hovering a row looks like selecting
it. Point `rowHoverBg` at `surface.surfaceHover` and keep `surfaceSelected` for real selection.

### antd tokens (`buildAntdTheme`)
`algorithm` from `family`. `colorPrimary` = `brand.primary`; `colorInfo/Success/Warning/Error` =
`semantic.*.solid`; `colorBgLayout` = `background`; `colorBgContainer` = `surface`;
`colorBgElevated` = `surfaceElevated`; `colorBgMask` = `surfaceOverlay`; `colorBorder` =
`border.default`; `colorBorderSecondary` = `border.subtle`; `colorText` / `Secondary` /
`Tertiary` / `Quaternary` = `text.primary` / `secondary` / `muted` / `disabled`;
`colorPrimaryHover` / `colorPrimaryActive` from `brand`. Pass explicit values; do not let antd
derive the palette from `colorPrimary`, or status tints drift from the measured ones.

### Loading the presets (implemented)
`theme/presets.ts` imports `themePresets.json` and exports `resolveThemeTokens(scheme, isDark,
custom)`, the one function every consumer goes through. `public/theme-boot.js` repeats only
each preset's background and text for the pre-paint (no flash at startup);
`theme/themeBoot.test.ts` fails if they drift. Do not copy values anywhere else.

## Migration from the 22 color schemes
Today: `ColorSchemeId` has 22 schemes plus `custom`, each with a light and a dark variant;
`themeStore` (persist key `magiclens-theme`, no `version` yet) stores `lightScheme` and
`darkScheme`; store defaults are `white` / `black`, `normalizeColorScheme` falls back to `rose`,
and `design-system/tokens.ts` names coral `#FF5F6D` as the brand accent. `palette.ts` still
documents a violet brand palette. Three different "brand colors" in code is the problem the
presets solve.

Steps:
1. Add the six presets; new `ThemePresetId = 'cloud' | 'slate' | 'lavender' | 'midnight' |
   'graphite' | 'ocean'`. Store fields become `lightPreset` (light family only) and
   `darkPreset` (dark family only).
2. Add `version: 1` and a `migrate` to the persisted store, mapping old values:

| Old scheme | → light preset | → dark preset |
|---|---|---|
| `white`, `black`, `ember` | `cloud` | `graphite` |
| `rose`, `sunset`, `dune`, `forest`, `matcha`, `skywings`, `webstrike`, `arcforge`, `leafstorm`, `ocean`, `ink` | `cloud` | `midnight` |
| `lagoon` | `cloud` | `ocean` |
| `slate`, `nightcape` | `slate` | `graphite` |
| `violet`, `orchid`, `nebula`, `moonprism`, `shadowflame` | `lavender` | `midnight` |
| `custom` | `cloud` + keep the custom accent (see below) | `midnight` + custom accent |
| missing / unrecognised | `cloud` | `midnight` |

3. Replace `normalizeColorScheme`'s `rose` fallback and `brandAccent` (`#FF5F6D`) with the
   preset defaults; delete the violet `brand` export in `palette.ts` once unused.
4. Settings > Appearance: two rows of three preset cards (light, dark) with real previews.
   The four scheme groups (base, classic, worlds, studio) and their i18n keys go away.
5. Status colors: apply the StatusBadge table above in the same change, then remove
   `--ml-status-orange-*`.
6. Hardcoded colors: about 970 hex literals in 26 TS/TSX files plus CSS today. Replace them
   file by file as files are touched, starting with status and chart code; never add new ones.
7. Verify: all six presets on a cluster with mixed pod states, the contrast script, and the
   quality gate in `SKILL.md`.

### Custom accent (decision pending)
The custom-theme feature lets users pick their own accent or full palette. Recommended: keep it,
narrowed to **accent only**. A custom accent replaces `brand.primary`, `primaryHover`,
`primaryActive`, `focus` and `interactive.focusRing`; surfaces, text and semantics stay the
preset's. Reject (with a message) an accent that fails 4.5:1 for `onPrimary` text or 3:1
against `surface`, or whose hue is within the success-green (≈140 to 170°) or danger-red
(≈345 to 15°) range. Full custom palettes are retired, because they cannot guarantee status
contrast.

## Theme values
Generated from `themePresets.json`. Columns: light presets, then dark presets.

### brand

| Token | Cloud | Slate | Lavender | Midnight | Graphite | Ocean |
|---|---|---|---|---|---|---|
| `brand.primary` | `#2563EB` | `#2B5FD9` | `#6741D9` | `#5B93FF` | `#6B9BFF` | `#2CC0E8` |
| `brand.primaryHover` | `#1D4ED8` | `#234FBA` | `#5835C2` | `#7AA8FF` | `#88AFFF` | `#5BD0F0` |
| `brand.primaryActive` | `#1E40AF` | `#1D4299` | `#4A2BA6` | `#4A80EE` | `#5687F0` | `#15A6CF` |
| `brand.onPrimary` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#06101F` | `#0B0B0D` | `#04161F` |
| `brand.secondary` | `#0E7490` | `#475569` | `#2563EB` | `#22D3EE` | `#A1A1AA` | `#5B93FF` |
| `brand.accent` | `#0891B2` | `#0E7490` | `#8B5CF6` | `#38BDF8` | `#7DD3FC` | `#7DD3FC` |
| `brand.focus` | `#2563EB` | `#2B5FD9` | `#6741D9` | `#7AA8FF` | `#88AFFF` | `#5BD0F0` |

### surface

| Token | Cloud | Slate | Lavender | Midnight | Graphite | Ocean |
|---|---|---|---|---|---|---|
| `surface.background` | `#F7F8FA` | `#ECEFF3` | `#F7F6FC` | `#0A1020` | `#0F0F11` | `#06171F` |
| `surface.backgroundSecondary` | `#EFF1F4` | `#E4E8EE` | `#EFEDF8` | `#0E1528` | `#131315` | `#081D27` |
| `surface.sidebar` | `#F2F4F7` | `#E7EBF0` | `#F2F0FA` | `#0C1324` | `#111113` | `#071A23` |
| `surface.header` | `#F7F8FA` | `#ECEFF3` | `#F7F6FC` | `#0A1020` | `#0F0F11` | `#06171F` |
| `surface.surface` | `#FFFFFF` | `#F8FAFC` | `#FFFFFF` | `#111A2E` | `#17171A` | `#0B232E` |
| `surface.surfaceHover` | `#F3F5F8` | `#EFF2F6` | `#F5F3FC` | `#172238` | `#1E1E22` | `#0F2B38` |
| `surface.surfaceActive` | `#E9ECF1` | `#E2E7EE` | `#EBE7F7` | `#1D2943` | `#25252A` | `#143443` |
| `surface.surfaceElevated` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#162036` | `#1B1B1F` | `#0E2834` |
| `surface.surfaceOverlay` | `rgba(15, 23, 42, 0.40)` | `rgba(15, 26, 43, 0.45)` | `rgba(27, 21, 48, 0.40)` | `rgba(2, 6, 23, 0.62)` | `rgba(0, 0, 0, 0.62)` | `rgba(1, 10, 14, 0.62)` |
| `surface.surfaceSelected` | `#E8F0FE` | `#E1E9F8` | `#EEE9FF` | `#1A2B50` | `#1D2536` | `#0F3748` |

### text

| Token | Cloud | Slate | Lavender | Midnight | Graphite | Ocean |
|---|---|---|---|---|---|---|
| `text.primary` | `#0F172A` | `#0F1A2B` | `#1B1530` | `#E7EBF3` | `#EDEDEF` | `#E2F0F4` |
| `text.secondary` | `#384356` | `#334055` | `#3D3656` | `#B3BCCD` | `#B8B8BF` | `#A8C4CC` |
| `text.muted` | `#566175` | `#4F5C6F` | `#5C5575` | `#8C97AD` | `#8F8F98` | `#7FA0AA` |
| `text.disabled` | `#98A1B0` | `#959FAE` | `#A19CB5` | `#566078` | `#5B5B63` | `#4C6A74` |
| `text.inverse` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#0A1020` | `#0F0F11` | `#06171F` |

### border

| Token | Cloud | Slate | Lavender | Midnight | Graphite | Ocean |
|---|---|---|---|---|---|---|
| `border.default` | `#DCE0E7` | `#D1D7E0` | `#E0DCEE` | `#243049` | `#2A2A30` | `#173745` |
| `border.subtle` | `#E9ECF1` | `#DFE4EB` | `#ECE9F5` | `#1A2338` | `#202024` | `#102E3B` |
| `border.strong` | `#818A99` | `#7A8494` | `#87819D` | `#5E6B87` | `#6A6A74` | `#4D7584` |
| `border.focus` | `#2563EB` | `#2B5FD9` | `#6741D9` | `#7AA8FF` | `#88AFFF` | `#5BD0F0` |

### interactive

| Token | Cloud | Slate | Lavender | Midnight | Graphite | Ocean |
|---|---|---|---|---|---|---|
| `interactive.hover` | `rgba(15, 23, 42, 0.04)` | `rgba(15, 26, 43, 0.05)` | `rgba(27, 21, 48, 0.04)` | `rgba(231, 235, 243, 0.05)` | `rgba(237, 237, 239, 0.05)` | `rgba(226, 240, 244, 0.05)` |
| `interactive.active` | `rgba(15, 23, 42, 0.08)` | `rgba(15, 26, 43, 0.09)` | `rgba(27, 21, 48, 0.08)` | `rgba(231, 235, 243, 0.09)` | `rgba(237, 237, 239, 0.09)` | `rgba(226, 240, 244, 0.09)` |
| `interactive.selected` | `#E8F0FE` | `#E1E9F8` | `#EEE9FF` | `#1A2B50` | `#1D2536` | `#0F3748` |
| `interactive.focusRing` | `#2563EB` | `#2B5FD9` | `#6741D9` | `#7AA8FF` | `#88AFFF` | `#5BD0F0` |
| `interactive.disabled` | `#EEF0F3` | `#E4E8EE` | `#EFEDF5` | `#161E31` | `#1B1B1F` | `#0E2632` |

### semantic

| Token | Cloud | Slate | Lavender | Midnight | Graphite | Ocean |
|---|---|---|---|---|---|---|
| `semantic.success.fg` | `#047857` | `#046C4E` | `#047857` | `#4ADE95` | `#4ADE95` | `#4ADE80` |
| `semantic.success.bg` | `#E6F5EE` | `#E1F1EA` | `#E6F5EE` | `#0F2925` | `#112420` | `#0C2A22` |
| `semantic.success.border` | `#A6DCC3` | `#9FD3BB` | `#A6DCC3` | `#1F5747` | `#22513F` | `#1D5640` |
| `semantic.success.solid` | `#059669` | `#059669` | `#059669` | `#34D399` | `#34D399` | `#4ADE80` |
| `semantic.success.solidHover` | `#047857` | `#047857` | `#047857` | `#6EE7B7` | `#6EE7B7` | `#86EFAC` |
| `semantic.warning.fg` | `#A1470A` | `#954108` | `#A1470A` | `#FBBF24` | `#FBBF24` | `#FBBF24` |
| `semantic.warning.bg` | `#FDF3E1` | `#F9EEDB` | `#FDF3E1` | `#2A2213` | `#262012` | `#22231A` |
| `semantic.warning.border` | `#F2CB8B` | `#EBC582` | `#F2CB8B` | `#5C4716` | `#574415` | `#544818` |
| `semantic.warning.solid` | `#D97706` | `#D97706` | `#D97706` | `#F59E0B` | `#F59E0B` | `#F59E0B` |
| `semantic.warning.solidHover` | `#B45309` | `#B45309` | `#B45309` | `#FBBF24` | `#FBBF24` | `#FBBF24` |
| `semantic.danger.fg` | `#B91C1C` | `#AA1A1A` | `#B91C1C` | `#FC8181` | `#FC8181` | `#FB8A9B` |
| `semantic.danger.bg` | `#FDECEC` | `#F9E7E7` | `#FDECEC` | `#311720` | `#2C171B` | `#2A1822` |
| `semantic.danger.border` | `#F4B4B4` | `#EBADAD` | `#F4B4B4` | `#6B2A33` | `#652A31` | `#652C3D` |
| `semantic.danger.solid` | `#DC2626` | `#DC2626` | `#DC2626` | `#F87171` | `#F87171` | `#FB7185` |
| `semantic.danger.solidHover` | `#B91C1C` | `#B91C1C` | `#B91C1C` | `#FCA5A5` | `#FCA5A5` | `#FDA4AF` |
| `semantic.info.fg` | `#0369A1` | `#035F92` | `#0369A1` | `#56C6F5` | `#56C6F5` | `#93C5FD` |
| `semantic.info.bg` | `#E5F2FA` | `#E0EEF7` | `#E5F2FA` | `#0C2438` | `#0F2130` | `#0E2440` |
| `semantic.info.border` | `#A5D2EE` | `#9CCAE6` | `#A5D2EE` | `#1D4E6E` | `#1F4B66` | `#25497A` |
| `semantic.info.solid` | `#0284C7` | `#0284C7` | `#0284C7` | `#38BDF8` | `#38BDF8` | `#60A5FA` |
| `semantic.info.solidHover` | `#0369A1` | `#0369A1` | `#0369A1` | `#7DD3FC` | `#7DD3FC` | `#93C5FD` |
| `semantic.neutral.fg` | `#475569` | `#434F60` | `#4F4A63` | `#A0ABBF` | `#A6A6AE` | `#93B0B9` |
| `semantic.neutral.bg` | `#EEF1F5` | `#E6EAF0` | `#EFEDF5` | `#1A2234` | `#1E1E22` | `#112C38` |
| `semantic.neutral.border` | `#CDD3DC` | `#C7CED8` | `#D3CFE0` | `#334058` | `#38383F` | `#2B4D5A` |
| `semantic.neutral.solid` | `#64748B` | `#64748B` | `#6E6886` | `#8C97AD` | `#8F8F98` | `#7FA0AA` |
| `semantic.neutral.solidHover` | `#475569` | `#475569` | `#4F4A63` | `#B3BCCD` | `#B8B8BF` | `#A8C4CC` |

### chart

| Token | Cloud | Slate | Lavender | Midnight | Graphite | Ocean |
|---|---|---|---|---|---|---|
| `chart.series[0]` | `#257DE0` | `#257DE0` | `#6A4CE2` | `#338CED` | `#338CED` | `#338CED` |
| `chart.series[1]` | `#F47230` | `#F47230` | `#F47230` | `#E76624` | `#E76624` | `#E76624` |
| `chart.series[2]` | `#00B894` | `#00B894` | `#0A8CA8` | `#00A888` | `#00A888` | `#00A888` |
| `chart.series[3]` | `#F2A600` | `#F2A600` | `#F2A600` | `#D28E05` | `#D28E05` | `#D28E05` |
| `chart.series[4]` | `#EE7FAC` | `#EE7FAC` | `#EE7FAC` | `#E24D8B` | `#E24D8B` | `#E24D8B` |
| `chart.series[5]` | `#B5651D` | `#B5651D` | `#B5651D` | `#B8742A` | `#B8742A` | `#B8742A` |
| `chart.series[6]` | `#6A4CE2` | `#6A4CE2` | `#00B894` | `#9887EF` | `#9887EF` | `#9887EF` |
| `chart.series[7]` | `#0A8CA8` | `#0A8CA8` | `#257DE0` | `#1AA3C2` | `#1AA3C2` | `#1AA3C2` |
| `chart.grid` | `#E9ECF1` | `#DFE4EB` | `#ECE9F5` | `#1A2338` | `#202024` | `#102E3B` |
| `chart.axis` | `#566175` | `#4F5C6F` | `#5C5575` | `#8C97AD` | `#8F8F98` | `#7FA0AA` |
| `chart.tooltipBg` | `#0F172A` | `#0F1A2B` | `#1B1530` | `#E7EBF3` | `#EDEDEF` | `#E2F0F4` |
| `chart.tooltipFg` | `#F8FAFC` | `#F8FAFC` | `#F8F7FC` | `#0A1020` | `#0F0F11` | `#06171F` |
