# MagicLens UX Principles

Decision order when goals conflict: usability, information clarity, accessibility, brand
consistency, performance, visual refinement.

## 1. The cluster is the subject
- Every screen answers one question first: "Is anything wrong, and where?" Problems sort and
  surface before healthy items in overview and "problems" views.
- Show real data or say why there is none. Never placeholder numbers, demo values in a
  connected view, or controls that do nothing.
- Show where the user is at all times: cluster, context, namespace. Actions that change a
  cluster show the target cluster in the confirmation (production clusters especially).
- Prefer showing the cause next to the symptom: a failing pod row links to its last event and
  last log lines.

## 2. Layout and density
- Desktop app, data-dense by default. Minimum window 1024 × 640; design at 1440 × 900 and
  check 1280 × 800 and a 4K display at 200%.
- Structure: cluster tabs (top), resource sidebar (left, 260 px), content (table or detail),
  optional right drawer. Molly's panel docks to the side; it never covers a table's columns.
- Tables fill the available height (`ResizableTable` fit-page); no page-level scroll around a
  scrolling table.
- One primary action per view, top right of the content toolbar. Search / filters top left.
- Group with spacing and background before adding lines or boxes. No cards inside cards.
- Respect platform conventions: macOS traffic lights and menu bar, Windows title bar controls;
  the drag region never contains controls.

## 3. Interaction
- **Keyboard first-class.** Every action reachable by keyboard; visible focus; logical tab order;
  `Esc` closes the top layer; arrow keys move in tables and menus; shortcuts shown in tooltips
  and menus. Global shortcuts are defined in one registry; do not bind keys ad hoc.
- **Fast feedback.** Acknowledge every action within 100 ms (pressed state, spinner, optimistic
  row state). Long operations show progress and can be cancelled when the API allows.
- **Safe by default.** Destructive or wide-impact actions need confirmation proportional to the
  impact (see `component-standards.md`). Read-only actions never ask.
- **Undo over confirm** where the platform allows it (e.g. scale back, re-cordon); confirm where
  it cannot be undone.
- **Preserve context.** Filters, sort, column widths, scroll position and selected namespace
  persist per cluster and survive tab switches.
- **No polling the user can feel.** Use watches; when polling is unavoidable, do it once per
  resource type and cluster, pause it in hidden windows and inactive tabs.

## 4. Motion
Motion explains change (something appeared, moved, updated). It is never decoration.

| Use | Duration | Easing |
|---|---|---|
| Hover, press, focus | 120 ms | `cubic-bezier(0.23, 1, 0.32, 1)` (ease-out) |
| Popover, dropdown, tooltip in | 150 to 180 ms | ease-out; out at about 70% of in |
| Drawer, modal, panel | 200 to 250 ms | ease-out; spring `{ stiffness: 420, damping: 32 }` allowed |
| Row inserted / updated highlight | 200 ms fade | ease-out |

- Animate `transform` and `opacity` only. Never animate width, height, top/left or
  box-shadow on large lists.
- **No infinite animations** in the working UI (no pulsing buttons, breathing dots, shimmering
  borders). Allowed loops: a spinner while something is actually loading, and a skeleton
  shimmer, both removed as soon as data arrives.
- Live data updates do not animate counters or bars on every tick; update in place.
- `prefers-reduced-motion: reduce`: `global.css` already cuts transitions app-wide. New
  framer-motion code also checks `useReducedMotion()` and falls back to an opacity change or
  none.
- Use framer-motion 12 (and the shared primitives in `components/ui/motion/` once that folder
  is merged), or CSS transitions. Tokens: `motion.fast` 0.12 s, `normal` 0.18 s, `slow` 0.28 s.

## 5. Accessibility (WCAG 2.2 AA)
- Contrast: 4.5:1 text, 3:1 large text and UI parts, checked for all six presets by
  `check-contrast.cjs`. A new token pairing gets a new check in that script.
- Color is never the only signal (status, diffs, errors, chart series, validation).
- Focus visible (2.4.7) and not obscured by sticky headers or drawers (2.4.11).
- Target size at least 24 × 24 px (2.5.8); toolbar icon buttons are 30 px.
- Every icon-only control has an `aria-label` and a tooltip. Tables use real table semantics
  (antd does); status badges expose their text.
- Live regions: announce completed or failed long-running actions politely; never announce
  every watch update.
- Zoom to 200% without loss of function; text respects the user's font and weight settings.
- Dragging (column resize, split panes) has a keyboard or menu alternative (2.5.7).

## 6. Writing
Voice and casing rules are in `brand-guidelines.md`. In addition:
- Titles name the thing ("Pods"), not the activity ("Viewing pods").
- Empty, error and loading text names the object and scope ("No events in the last hour for
  `api-7d9f-x2kq`").
- Error messages: what happened, why (raw Kubernetes reason in mono), what to do. Include a copy
  button for the raw error.
- Avoid "please", "simply", "just", "easily". Avoid jargon the user did not bring (internal
  module names, IPC channel names).
- Every new string goes into all seven locale files via i18next keys; missing translations
  fall back to English for the whole sentence, never half.

## 7. Performance is UX
- Interaction to next paint under 200 ms for filtering, sorting and tab switches on 5,000 rows.
- No layout shift when data arrives: reserve space with skeletons; fixed column widths.
- Memoize row renderers; do not rebuild column definitions per render.
- Close watches, port-forwards and log streams when their view or cluster closes.

## 8. Before calling UI work done
Run the quality gate in `SKILL.md`. Also check by hand:
- All six presets, in both a healthy and a failing cluster state.
- Keyboard-only pass through the changed screen.
- Longest locale (German) and a CJK locale.
- Reduced-motion setting on.
- The empty, loading and error states of every changed view.
