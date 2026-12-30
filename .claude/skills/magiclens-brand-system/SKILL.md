---
name: magiclens-brand-system
description: Official MagicLens brand identity and design system authority. Use before any MagicLens frontend, UI, theme, color, typography, chart, table, status-badge or layout work in src/renderer, and when adding or restyling components, pages or themes.
---

# MagicLens Brand & Design System

MagicLens is an enterprise Kubernetes management and observability desktop app (Electron + React).
Positioning: **"See Your Infrastructure Clearly."** It must feel like a mature commercial
infrastructure product: precise, calm, data-dense, trustworthy. Not playful, not decorative.

## Decision order
1. Usability 2. Information clarity 3. Accessibility (WCAG 2.2 AA) 4. Brand consistency
5. Performance 6. Visual refinement. No effect without a purpose.

## Actual stack (inspected 2026-12-14) — reuse, do not duplicate
| Need | Use (installed) | Do NOT add |
|---|---|---|
| Components | antd 6.7.3, themed via ConfigProvider tokens + `--ml-*` CSS variables | shadcn/ui, Radix, MUI (would duplicate antd) |
| Styling | Plain CSS with `--ml-*` variables (`src/renderer/src/styles/*.css`) | Tailwind (no build integration; would fork the token system) |
| Icons | lucide-react via `components/ui/Icon.tsx` (sizes 20/18/16/14/12, stroke from size) | @ant-design/icons in new code |
| Motion | framer-motion 12 (+ `components/ui/motion/` primitives once merged from `fix/v0.1.37-stability`); CSS easing `cubic-bezier(0.23,1,0.32,1)` | GSAP, other motion libs |
| Charts | ECharts 6 via `components/ui/chart/` (`EChart`, `BarRows`, `chartTheme`). Recharts was removed | Importing `echarts` directly, a second chart library, hex colors in chart options |
| Tables | antd Table via `utils/ResizableTable.tsx` (resize, sticky header, fit-page) | TanStack Table unless antd Table is measured as the bottleneck |
| Notifications | antd `message` / `notification` (167 call sites) | Sonner (would duplicate) |
| Forms | antd Form | React Hook Form + Zod unless a form needs schema validation shared with main |
| State | zustand 5, @tanstack/react-query 5 | — |
| i18n | i18next, 7 locales (en, tr, de, fr, ja, ko, zh) | Hardcoded strings |
| Fonts | Inter Variable (UI), JetBrains Mono (code, identifiers, IPs, quantities), Outfit 300 for the name only (`components/ui/BrandName.tsx`) | New font families |

## Rules
- **Tokens only.** Colors come from the presets in `src/renderer/src/theme/themePresets.json`
  (resolved by `theme/presets.ts`), exposed as antd tokens and `--ml-*` CSS variables by
  `theme/buildTheme.ts`. No new hex values in
  components or CSS. Check: `node .claude/skills/magiclens-brand-system/check-contrast.cjs`.
- **Presets, in three gallery groups (`THEME_GROUPS` in `theme/presets.ts`):** light Cloud, Slate,
  Arctic, Contrast, Dune; pastel (light family) Lavender, Peach, Mint, Sky, Rose, Butter; dark Midnight,
  Graphite, Onyx, Ocean, Dusk, Plum, Espresso. Same keys in all. New presets: add to the JSON,
  `ThemePresetId`, a `THEME_GROUPS` entry, `public/theme-boot.js` PRESET_PAINT, the gallery
  description key and i18n. A pastel tints the surfaces; its accent stays a deep, non-status hue.
- **Status semantics never change between themes:** Healthy/Ready/Running = success (green);
  Warning/Degraded = warning (amber); Failed/Critical/CrashLoop/ImagePull = danger (red);
  Pending/Progress/Creating = info (blue); Terminating = neutral with a warning dot;
  Unknown = neutral (gray). Always dot/icon **plus** text label, never color alone.
  Use `components/ui/StatusBadge.tsx` (variables `--ml-status-<tone>-{fg,bg,border,solid}`);
  do not create per-page status color functions.
- **Brand color is for primary actions, selection and focus**, not for decoration or status.
  Logo green (terminal mark) is never used as a UI accent: it collides with success.
- **Chart series** take `chart.series` slots in order and the color follows the entity (one
  node = one color across a page's charts); never green or red for series identity (those mean
  status). Thresholds use semantic solids + a label.
- Monospace + tabular numbers for names, IPs, images, quantities, metrics.
- Motion: 120–250 ms, ease-out, transform/opacity only, no infinite loops, respect
  `prefers-reduced-motion`. See `references/ux-principles.md`.
- Never fabricate cluster data, never add non-functional controls, never mix languages in one view.

## References (read the one you need)
- `references/brand-guidelines.md` — positioning, voice, logo usage, iconography
- `references/color-system.md` — token structure, all theme values, mapping to `--ml-*`
- `references/typography.md` — type scale, fonts, numeric rules
- `references/component-standards.md` — buttons, inputs, tables, badges, dialogs, charts
- `references/ux-principles.md` — layout, density, motion, accessibility, writing
- `src/renderer/src/theme/themePresets.json` — machine-readable source for all theme values

## Quality gate before calling UI work done
All themes viewed · status colors correct · tables + charts checked · keyboard focus visible ·
no console errors · `npx tsc --noEmit -p tsconfig.web.json`, eslint, `npx vitest run` pass ·
contrast script passes · no new hardcoded colors (`grep -rn "#[0-9a-fA-F]\{6\}" src/renderer/src`).
