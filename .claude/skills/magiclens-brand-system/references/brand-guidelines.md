# MagicLens Brand Guidelines

## Positioning
**"See Your Infrastructure Clearly."**

MagicLens is a desktop app for people who run Kubernetes in production: platform engineers,
SREs, and on-call developers. They open it when something matters: an incident, a rollout, an
audit. The brand earns trust by being **accurate, fast to read and calm under pressure**.

| MagicLens is | MagicLens is not |
|---|---|
| Precise: exact numbers, exact names, exact times | Approximate or "vibes" dashboards |
| Calm: neutral surfaces, color only where it means something | Colorful, gradient-heavy, glowing |
| Dense but ordered: many rows, clear hierarchy | Sparse marketing layouts with big empty cards |
| Honest: shows unknown as unknown, errors with causes | Hides failure, invents data, shows fake controls |
| A tool: the cluster is the subject | A showcase for the app's own visuals |

Reference class: mature infrastructure products (Grafana, Datadog, Linear, VS Code, GitHub
Desktop). Not consumer apps, games or crypto dashboards.

## Brand name
- Written **MagicLens**: one word, capital M and L. Never "Magic Lens", "Magiclens", "MAGICLENS".
  As the brand it is set as the wordmark (see Logo → Wordmark).
- The assistant inside the app is **Molly**. Molly is a feature name, not a second brand: no
  separate logo, color or font for Molly.
- The company is **Magicorn**. Its logo (`assets/magicorn-logo.png`) appears only in About /
  Settings credits, never in the working UI.

## Voice and tone
Write like a senior SRE leaving a clear note for a colleague.

- **Plain and specific.** "3 pods are failing in `payments`" beats "Some issues detected".
- **Cause, then action.** Errors say what failed, the likely reason and what to do next:
  "Couldn't reach the API server (connection refused). Check your network or the kubeconfig context."
- **No blame, no drama.** No "Oops!", "Uh-oh", exclamation marks, emoji or jokes in product UI.
- **Kubernetes words stay Kubernetes words.** Pod, Deployment, CrashLoopBackOff, namespace are
  not translated or softened, in any locale. Resource kinds keep their canonical casing.
- **Sentence case** for labels, buttons, titles and menu items ("Restart deployment", not
  "Restart Deployment"). Proper nouns and Kubernetes kinds keep their own casing.
- **Verbs on buttons.** "Scale", "Delete pod", "Copy YAML". Not "OK", "Submit", "Yes".
- **Numbers carry units** ("512 MiB", "250m CPU", "3 of 5 ready", "4 min ago").
- **One language per view.** All seven locales (en, tr, de, fr, ja, ko, zh) go through i18next;
  never hardcode strings, never mix a translated label with an English sentence beside it.

## Logo

### Current mark
A **lens holding a command prompt**: a blue ring with a white chevron and a green cursor (`>_`)
inside it, on a deep navy rounded square. The ring is the lens; the prompt is the terminal the
product has always carried in its icon.

All files come from one geometry in `scripts/build-brand-icons.mjs`. Change the mark there and run
`node scripts/build-brand-icons.mjs`; do not edit the generated files.

| File | Used for |
|---|---|
| `src/renderer/src/assets/logo.svg` | Every logo the interface draws |
| `resources/icon.png` | Window, dock and notification icon |
| `build/icon.png` | Packaged app icon (electron-builder derives icns / ico) |
| `resources/trayTemplate*.png` | macOS menu bar, one color |

Colors of the mark, and how the UI uses them:

| Mark element | Color | UI role |
|---|---|---|
| Lens ring | `#38BDF8` to `#2563EB` | **Lens Blue** `#2563EB` = Cloud `brand.primary`; the light end informs dark-theme accents |
| Navy tile | `#1B2640` to `#141B2D` | Source of the Midnight surfaces (`#0A1020` / `#111A2E`) |
| Cursor | `#34D399` to `#2DD4BF` | **Not a UI color.** Green means "healthy" in the UI; reusing it as an accent makes status ambiguous |
| Chevron | `#FFFFFF` | Inverse text |

### Wordmark
The name is set in **Outfit 300** (light), no extra letter-spacing, through
`components/ui/BrandName.tsx`: thin strokes of one weight and round bowls.
It keeps that face whatever interface font the user picks. Size and color come from the place that
shows it. Write the name with `BrandName` wherever it stands as the brand (sidebar, loading, about,
tour); in running text ("MagicLens will restart") it is plain text in the interface font.

### Earlier mark and trademark note
Until 2026-12-30 the icon was a heptagon around a ship's wheel, which closely redraws the
**Kubernetes logo**, a registered trademark of The Linux Foundation. The lens mark replaced it and
uses neither shape.

- Do not bring the heptagon or the wheel back into brand assets, UI illustrations or empty states.
- The website (`website/`) and the README screenshots still show the earlier mark.
- No trademark search has been run on the lens mark itself; do that before registering it or
  using it in paid marketing. This is a risk note, not legal advice.
- Wording that is fine: "MagicLens for Kubernetes", "a Kubernetes desktop client".
  Wording to avoid: anything implying endorsement ("official", "certified", "by Kubernetes").

### Usage rules
- Minimum size: 16 px (tray / favicon), 24 px in UI chrome, 48 px on splash/login.
- Clear space around the mark: at least 25% of its width.
- On light themes the mark keeps its navy tile; do not cut the symbol out onto white.
- Do not: stretch, rotate, recolor, add shadows or glow, animate it in loops, place it on busy
  images, or combine it with other logos in one lockup.
- The app icon (`build/icon.png`) and the in-app logo are the same artwork. The macOS tray uses
  the one-color template `resources/trayTemplate*.png`: the same lens and prompt without the
  tile, redrawn with strokes that hold at 18 px.
- Where the logo appears today: login, splash/intro, loading, welcome card, cluster tab bar,
  chrome actions, mobile app bar, settings/about, feature tour. A new placement needs a reason;
  the working screens (resource tables, details, logs) carry no logo.

## Iconography
- **One set:** lucide-react via `components/ui/Icon.tsx`. Sizes 20 (default), 18 (toolbar),
  16 (action), 14 (detail), 12 (micro). Icon to label gap 8 px.
- **One stroke, 1.75, from 16 px up** (`iconStrokeFor` in `design-system/tokens.ts`), so a row
  of icons has one weight and sits as light as the 13 px text beside it. The two small sizes are
  compensated (2 at 14 px, 2.25 at 12 px) so the drawn line never falls under about 1.1 px and
  goes grey on 1x screens. Don't pass a thinner `strokeWidth` to icons of 20 px or less; large
  empty-state illustrations (28 px+) may go thinner.
- **Draw an icon at the size it is shown.** Pass that size to `Icon`; do not resize the SVG in
  CSS, or the stroke is the one meant for another size. Menu rows and toolbars use 16, text
  beside a 13 px label in a small button 14, fold arrows and tab close buttons 12.
- **Count badges** (e.g. the notification bell): pill, 16 px tall, 10.5 px bold tabular digits,
  `status.danger.solid` with `--ml-on-danger` text and a 2 px ring in the bar's background.
  Never below 10 px text.
- `@ant-design/icons` is still in `package.json` but no source file imports it. Do not start
  using it; antd components that render their own internal icons are fine.
- Third-party product logos (`icons/HelmLogo.tsx`, `ArgoLogo.tsx`, `AppsLogos.tsx`) identify
  those tools only. Keep their own colors, do not restyle them into the MagicLens palette, and do
  not use them decoratively.
- Icons support a label; they do not replace it, except for universal toolbar actions (close,
  search, refresh, more), which then need a tooltip and an `aria-label`.
- Status is never icon-only or color-only: dot or icon **plus** text (see `component-standards.md`).

## Imagery and decoration
- No stock photos, 3D illustrations, mascots, gradient blobs, glassmorphism or neon glows in the
  working UI.
- Empty states use a single lucide icon (24 to 32 px, `text.muted`), one sentence of what is
  missing, and one action if there is one.
- Cluster backgrounds (`assets/cluster-backgrounds`) are a user choice for the cluster tab; they
  never sit behind tables, logs or text.

## Theme names
The six presets (Cloud, Slate, Lavender, Midnight, Graphite, Ocean) are named after neutral
materials and places. New themes follow the same rule: no names or color schemes that reference
characters, films, games, sports teams or other companies' properties. Several current schemes
in the "worlds" group (`skywings`, `moonprism`, `webstrike`, `nightcape`, `arcforge`,
`shadowflame`, `leafstorm`) are written as homages to recognizable fictional characters; they
are retired in the migration in `color-system.md`.
