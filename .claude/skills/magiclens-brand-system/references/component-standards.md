# MagicLens Component Standards

Build on antd 6 components themed through `buildAntdTheme`; style the rest with `--ml-*`
variables. Before creating a component, search `components/ui/` and `utils/` for one that
exists. Token names below refer to `themePresets.json` (see `color-system.md` for the CSS variable).

## Shared foundations
- **Corners:** rounded, from `radius.*` in `design-system/tokens.ts`: 4 px chips and tags,
  6 px controls (buttons, inputs, selects), 8 px panels and popovers, 10 px cards and list
  containers, 12 px settings cards and sheets. Status dots are circles. Older CSS that forces
  `border-radius: 0` is legacy;
  remove it when touching that area.
- **Borders:** layers separate by background, not lines (`lineWidth: 0`). Lines only for input
  outlines (`border.strong`), table header bottom and split panes (`border.default`).
- **Shadows:** none, except popovers / dropdowns / modals, which use the 1 px ring
  `--ml-shadow-lg`.
- **Spacing:** 4 px grid: 4, 8, 16, 24, 32, 40, 48 (`--ml-spacing-*`). Page and card padding
  16 px; toolbar gaps 8 px.
- **Control heights:** 32 px default (antd `controlHeight`, buttons too), 26 px small,
  38 px large, 34 px menu items. Hit area at least 24 × 24 px (WCAG 2.5.8).
- **Scrollbars:** one global rule at the top of `styles/global.css`: 10 px gutter, 4 px pill thumb
  (6 px on hover), no arrow buttons, tinted from `text.muted`. Re-tint an area with
  `--ml-scrollbar-thumb(-hover)`; never set `scrollbar-width: thin` / `scrollbar-color` (Chromium
  then ignores the themed bar). `scrollbar-width: none` is fine for hidden bars.
- **Focus:** every interactive element shows a 2 px `interactive.focusRing` outline with 2 px
  offset on `:focus-visible`. Never `outline: none` without a replacement.
- **States:** rest, hover (`interactive.hover` / `surfaceHover`), active (`interactive.active`),
  selected (`surfaceSelected`), focus, disabled (`text.disabled` on `interactive.disabled`,
  `cursor: not-allowed`, still has a tooltip saying why when the reason isn't obvious), loading.

## Buttons
One system for antd `<Button>` (tokens in `theme/buildTheme.ts`) and hand-rolled `.ml-btn`
(`styles/global.css`). Never restyle buttons per page with `!important`; pick a variant.

| Variant | antd / class | Look | Use |
|---|---|---|---|
| Primary | `type="primary"` / `.ml-btn--primary` | `brand.primary` fill, `brand.onPrimary` text; hover `primaryHover` | One per view or dialog: the main action |
| Default | default / `.ml-btn` | `surface` fill + 1 px `border.default`; hover `surfaceHover` and a stronger border | Secondary actions (Open, Connect, Cancel) |
| Text | `type="text"` / `.ml-btn--ghost` | No chrome, `text.secondary`; hover `interactive.hover` fill | Tertiary actions, icon buttons in rows and toolbars |
| Danger | `danger` / `.ml-btn--danger` | `danger.fg` text + `danger.border`; hover `danger.bg` | "Delete" entry points |
| Danger primary | `type="primary" danger` | `danger.solid` fill | Confirm button of a destructive dialog only |
| Icon only | `icon` without label / `.ml-btn--icon` | Square 32 / 26 px | Requires tooltip + `aria-label` |

- Sizes: 32 px default, 26 px `size="small"` (dense rows, inline), 38 px `size="large"` (empty states).
- Focus: 2 px `focusRing` outline, 1 px offset, on `:focus-visible` only.
- In a row of actions give text-labelled buttons a shared min-width so icons don't shift row to row.

- Labels are verbs in sentence case ("Restart", "Scale deployment").
- Loading: keep width, show antd's spinner, disable re-click. Do not swap the label for "Loading…".
- Do not put two primary buttons side by side. Order in dialogs: Cancel, then the action on the
  right (antd default).

## Inputs and forms
- antd Form, Input, Select, InputNumber. Inputs keep a 1 px outline (`border.strong` at rest,
  `brand.primary` on focus plus the 2 px focus shadow).
- Labels above fields, 13 px / 500. Helper text below in `caption` / `text.muted`. Errors below
  in `semantic.danger.fg` with an icon, saying how to fix it ("Must be a DNS-1123 name: lowercase
  letters, digits and '-'").
- Validate on blur and on submit, not on every keystroke. Keep entered values after an error.
- Search fields: lucide `Search` icon, placeholder that names the scope ("Filter pods by name or
  label"), `Esc` clears, `/` or `Ctrl/Cmd+F` focuses where the page has one main table.
- Quantity fields (CPU, memory, replicas) show the unit and accept Kubernetes notation.

## Tables (the most important surface)
Use antd Table through `utils/ResizableTable.tsx` (resizable columns, sticky header, fills the
page). Do not introduce another table library.

- **Density:** cell padding 6 × 12 px, 13 px text, row height about 32 px. Header 12 px / 500
  in `text.secondary`, `surface` background, bottom border `border.default`.
- **Rows:** no zebra stripes, no row borders. Hover `surfaceHover`; selected `surfaceSelected`
  with checkbox. Hover must not look like selection (see the `rowHoverBg` note in
  `color-system.md`).
- **Columns:** name first (mono, link color on hover only, opens the detail drawer), status
  second (StatusBadge), then numbers (right-aligned, tabular, mono for quantities), age last
  (relative, tooltip with absolute time). Namespace column only when viewing all namespaces.
- **Sorting:** every column with comparable data. Default sort: name, or status severity for
  "problems" views. Show the sort indicator.
- **Row actions:** a `MoreHorizontal` menu at the row end, visible on hover and on keyboard
  focus. Destructive items last, separated, in danger text.
- **Bulk actions:** appear in a bar above the table when rows are selected, with the count.
- **States:** loading = skeleton rows (keep the header), empty = one line explaining why
  ("No pods in `payments`" vs "No pods match 'api'") plus clear-filter action, error = inline
  banner with the cause and Retry. Never a blank table.
- **Live updates:** watched rows update in place without reordering under the cursor; new rows
  get a brief `surfaceSelected` fade (200 ms, no loop). Do not re-sort while the user is
  hovering or has a menu open.
- **Large data:** virtualize above ~500 rows; keep column widths stable while scrolling.

## Status badges
Always `components/ui/StatusBadge.tsx`. Do not write a status-to-color function anywhere else.

- Shape: 6 px dot (`semantic.*.solid`) + 11 px / 500 label (`semantic.*.fg`) on
  `semantic.*.bg`, square corners.
- The label is the real Kubernetes state string ("CrashLoopBackOff", "Pending"); a translated
  explanation goes in the `detail` tooltip, not in the label.
- Mapping is in `color-system.md` ("Kubernetes status mapping"). Pending = info,
  Unknown = neutral, Terminating = neutral with warning dot, CrashLoopBackOff = danger.
- Counts ("3/5 ready") use the worst state's color, with the numbers in tabular figures.
- Node conditions, events (Normal / Warning) and Helm / Argo statuses map onto the same five
  semantics; never introduce a sixth status color.

## Tags and labels
Kubernetes labels and annotations render as mono `key=value` chips on `surfaceActive`, neutral
color only. Colored tags are reserved for status. Long values truncate with a tooltip.

## Dialogs, drawers, popovers
- **Drawer** (right side) for resource details and edit forms, so the list stays visible.
  Width 560 to 720 px, resizable where content is wide (YAML).
- **Modal** for short decisions and confirmations only. Max width 520 px for confirmations.
- **Destructive confirmation:** title names the action and object ("Delete pod
  `api-7d9f-x2kq`?"), body says the consequence ("The Deployment will create a replacement.").
  For irreversible or wide-impact actions (delete namespace, drain node, uninstall release)
  require typing the resource name. The danger button repeats the verb ("Delete pod").
- Overlay `surfaceOverlay`; `Esc` closes; focus moves into the dialog and returns to the
  trigger on close.
- Popovers and dropdowns: `surfaceElevated`, 1 px ring, no arrow decoration beyond antd's.

## Notifications
antd `message` and `notification` only.
- `message.success` for quick confirmations of a user action (2 to 3 s).
- `notification` for background results and errors that need reading (no auto-close for
  errors; include the cause and, if possible, an action).
- Never notify for things the screen already shows. Never stack more than 3.
- Cluster alerts that persist (node pressure, failed rollout) belong in the UI state (banner,
  badge, alerts view), not in a toast that disappears.

## Tabs and navigation
- Cluster tabs (top) and resource navigation (left sidebar) are the two navigation layers;
  do not add a third persistent one.
- Selected nav item or tab: `surfaceSelected` + `text.primary` at weight 500, and nothing else:
  no accent bar, accent line or outline. Unselected: `text.secondary` at 400, icon 16 px in the
  ink of its label. Hover and selection share one shape (28 px rows with 6 px corners in the
  menus, 32 px rows with 8 px corners in the Settings and cluster-settings lists, 32 px tabs
  with 8 px corners for clusters, 28 px for the tabs inside a cluster).
- No full pills (999 px) on rows, tabs, fields or buttons, in any mode. Round is kept for what
  is round by nature: status dots, switches, count badges, avatars and theme swatches.
- Section headings in the sidebar are sentence case, 13 px / 400 in the muted ink: the name, a
  1 px rule that fills the row, the count, then the fold arrow at the right. Folded, the count
  and arrow always show; open, only on hover or focus.
- Liquid Glass (`<html data-glass>`, `styles/liquid-glass.css`) changes what the frame is made
  of, not its shape: rows, tabs and buttons keep their corners. The selected row and the open
  tab get a sheen and an edge highlight; the title bar's actions sit in three boxes as tall as a
  tab (corners 10 px) and the hairlines between them go. Sheets 12 px, menus 8 px.
- Settings pages (app and cluster): a heading above each card (13 px / 600, optional 12 px
  description), the card 12 px corners with a 1 px border and no shadow, rows at least 64 px
  with one hairline between them, label left and control right (or below it when the control
  is wide). Settings is a page that fills the window, opaque in every glass mode.
- Content tabs (antd Tabs): ink bar `brand.primary`, 13 px labels, no card-style tabs except
  for closable editor/log tabs.

## Charts
ECharts 6, tree-shaken. Register modules only in `components/ui/chart/echarts.ts`; render through
`EChart` (resize-aware host) and take colors, axes, legend and tooltip fragments from
`chartTheme.ts` (`useChartTheme()`), never hex values. `BarRows` covers "value per thing".
Colors and rules in `color-system.md` ("Chart colors"). Additionally:
- Every chart has a title with the unit ("CPU usage (cores)"), a legend or direct labels when
  there is more than one series, and a tooltip listing all series at the hovered time.
- Y axis starts at 0 for usage; show requests and limits as labelled dashed lines.
- Time axis uses the user's locale and 24 h in logs-adjacent views; show the time range.
- Empty / loading / no-metrics-server states are explicit text, never an empty grid.
- No 3D, no pie charts with more than 5 slices, no dual y-axes; use two charts.
- Sparklines in tables: 60 × 20 px, single series color, no axes, tooltip on hover.

## Logs, YAML, terminal
- Mono 12 px, line height 1.5, `--ml-terminal-*` colors (terminals stay dark in light themes).
- Log levels color only the level token (ERROR = danger fg, WARN = warning fg), not the whole
  line. Search hits use `surfaceSelected` background.
- YAML editors and diffs: additions `semantic.success.bg`, removals `semantic.danger.bg`, with
  `+` / `-` markers so the diff reads without color.

## Loading and empty states
- Skeletons that match the final layout for content under ~1 s expected; a spinner with text
  ("Connecting to `prod-eu`…") for operations with a known subject.
- Show progress for multi-step operations (connect, drain, rollout) with the current step.
- Empty states: icon (24 to 32 px, `text.muted`), one sentence, one action. No illustrations.
