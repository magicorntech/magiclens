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
`src/renderer/src/assets/logo.png` (also `build/icon.png`, `resources/icon.png`): a blue
heptagon frame around a white ship's wheel, with a green terminal badge (`>_`) at the lower
right, on a deep navy rounded square.

Colors sampled from the mark, and how the UI uses them:

| Mark element | Approx. color | UI role |
|---|---|---|
| Heptagon gradient | `#2563EB` to `#38BDF8` | **Lens Blue** `#2563EB` = Cloud `brand.primary`; the light end informs dark-theme accents |
| Navy tile | `#141B2D` to `#1B2640` | Source of the Midnight surfaces (`#0A1020` / `#111A2E`) |
| Terminal badge | `#34D399` to `#2DD4BF` | **Not a UI color.** Green means "healthy" in the UI; reusing it as an accent makes status ambiguous |
| Wheel | `#FFFFFF` | Inverse text |

### Trademark risk (open item, decision needed)
The heptagon-plus-ship's-wheel combination is the **Kubernetes logo**, a registered trademark
of The Linux Foundation. Trademark policies of this kind generally allow describing
compatibility ("for Kubernetes") but not using the mark as, or inside, another product's logo.
The MagicLens icon redraws that mark closely. This is a risk note, not legal advice: confirm
against the current Linux Foundation trademark usage guidelines, or with counsel, before
shipping new brand assets.

Until a decision is made:
- Keep using the current file; do not alter or recolor it ad hoc.
- Do not build new brand assets (splash art, marketing pages, stickers) on the wheel motif.
- Do not put the wheel motif in new UI illustrations or empty states.
- Wording that is fine: "MagicLens for Kubernetes", "a Kubernetes desktop client".
  Wording to avoid: anything implying endorsement ("official", "certified", "by Kubernetes").

Recommended direction for a replacement mark: a **lens** (circle or rounded aperture) built from
Lens Blue, optionally with the terminal badge kept as the product's own element. It must read at
16 px (tray, tab favicon) and in one color (macOS tray template).

### Usage rules
- Minimum size: 16 px (tray / favicon), 24 px in UI chrome, 48 px on splash/login.
- Clear space around the mark: at least 25% of its width.
- On light themes the mark keeps its navy tile; do not cut the symbol out onto white.
- Do not: stretch, rotate, recolor, add shadows or glow, animate it in loops, place it on busy
  images, or combine it with other logos in one lockup.
- The app icon (`build/icon.png`) and the in-app logo are the same artwork. The macOS tray uses
  the one-color template `resources/trayTemplate*.png`.
- Where the logo appears today: login, splash/intro, loading, welcome card, cluster tab bar,
  chrome actions, mobile app bar, settings/about, feature tour. A new placement needs a reason;
  the working screens (resource tables, details, logs) carry no logo.

## Iconography
- **One set:** lucide-react via `components/ui/Icon.tsx`. Sizes 20 (default), 18 (toolbar),
  16 (action), 14 (detail), 12 (micro). Icon to label gap 8 px.
- **Stroke follows size** (`iconStrokeFor` in `design-system/tokens.ts`): 2.25 at 12 px down to
  1.8 at 20 px, so the drawn line stays ~1.2-1.5 px and small icons don't go grey and blurry on
  1x screens. Don't pass a thinner `strokeWidth` to icons of 20 px or less; large empty-state
  illustrations (28 px+) may go thinner.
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
