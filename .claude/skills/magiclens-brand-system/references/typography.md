# MagicLens Typography

Defined in `src/renderer/src/design-system/tokens.ts` (`typography`) and applied through
`--ml-font-sans`, `--ml-font-mono` and `--ml-ui-font-weight`.

## Families
| Role | Family | Loaded by |
|---|---|---|
| UI text | **Inter Variable** (`'ss01'`, `'cv11'` on, set in `global.css`) | `@fontsource-variable/inter` |
| Code and data | **JetBrains Mono** 400 / 500 | `@fontsource/jetbrains-mono` |

Inter is the brand typeface: screenshots, docs, store listings and every design default use it.

User preference (Settings > Appearance, `shared/types/uiTypography.ts`): the UI font can be
switched to `system`, Manrope, Plus Jakarta Sans, Outfit or Sora, all bundled locally. That
choice is the user's; design and test against Inter, then check the widest alternative (Sora)
for truncation in tables and tabs. Do not add more families, and do not set `font-family`
directly in components: use `var(--ml-font-sans)` / `var(--ml-font-mono)`.

## Scale
Desktop density: 13 px body, matching VS Code / GitHub Desktop. Sizes are in px.

| Token | Size / weight / line height | Use |
|---|---|---|
| `largeTitle` | 28 / 600 / 1.2 | Splash, login, empty first-run screens only |
| `pageTitle` | 20 / 500 / 1.3 | One per page (resource list or detail title) |
| `sectionTitle` | 12 / 500 / 1.4, `letter-spacing: 0.03em` | Section labels inside a page or drawer. Sentence case; uppercase only for short sidebar group labels |
| `cardTitle` | 13 / 500 / 1.4 | Panel, card and modal titles |
| `body` | 13 / 400 / 1.5 | Default text, table cells, form labels |
| `caption` | 11 / 400 / 1.4 | Timestamps, helper text, axis labels, badge text |

Rules:
- Nothing under **11 px**. Badges (`ml-status-badge`) are 11 px / 500, the `md` size 12 px.
- Hierarchy comes from weight (400 / 500 / 600) and color (`text.primary` / `secondary` /
  `muted`), not from many sizes. Do not invent 14, 15, 17 px steps.
- No 700+ weights in UI. 600 is for `largeTitle` and key numbers in stat tiles only.
- `--ml-ui-font-weight` (user setting: regular / medium / semibold) raises body weight; layouts
  must not depend on the 400 width.
- `data-ui-contrast="soft"` mixes primary text toward the background; it applies to body text
  only. Do not apply it to `text.muted`, which is already at the 4.5:1 floor.

## Monospace
Use `var(--ml-font-mono)` for values a user might copy or compare character by character:

- Resource names, namespaces, labels, annotations, selectors
- Container images and tags, digests, UIDs
- IPs, ports, CIDRs, hostnames, URLs in detail views
- YAML, JSON, logs, terminal, events' raw messages
- Kubernetes quantities in tables (`250m`, `512Mi`) and metric readouts

Mono text in a sentence is 12 px against 13 px body so it does not look larger.

## Numbers
- `font-variant-numeric: tabular-nums` on every column, readout, timer, axis and counter that
  changes or is compared vertically. Already used in about 40 places in `global.css`; new
  number displays must add it.
- Right-align numeric table columns; align decimals by using the same precision per column.
- Units: a thin gap and `text.muted` for the unit ("512 MiB", "1.2 cores", "34%").
- Relative time for recent events ("4 min ago") with the absolute time in a tooltip; absolute
  ISO-like time (`2026-12-14 09:41:07`) in logs and exports.
- Format through the locale (`Intl.NumberFormat`, i18next) except Kubernetes quantities, which
  stay in Kubernetes notation.

## Truncation and wrapping
- Single-line cells truncate with an ellipsis and show the full value in a tooltip (and keep it
  copyable). Truncate in the middle for long names where the end differs
  (`payments-api-7d9…-x2kq`).
- Never truncate status text, error messages or numbers.
- Paragraph text: max ~80 characters per line in drawers, dialogs and docs panes.
- Test layouts in German (longest strings) and Japanese / Chinese (different line breaking).
