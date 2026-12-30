/** MagicLens design tokens — crisp desktop UI (GitHub Desktop / VS Code scale). */
/** Controls 6, small chips 4, cards/panels 8-10. Square edges were the pre-v0.1.37 look. */
export const radius = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  full: 999
} as const

export const iconSize = {
  default: 20,
  toolbar: 18,
  action: 16,
  detail: 14,
  micro: 12
} as const

export const iconStroke = 1.75 as const

/**
 * Stroke for a lucide icon (24-unit viewBox) at a given pixel size. From 16px up every icon takes
 * the one stroke, 1.75, so a row of icons has one weight and sits as light as the 13px text beside
 * it. Under 16px that stroke would draw a line thinner than about 1.1px, which goes grey and blurry
 * on 1x screens, so the two small sizes are compensated to keep the drawn line at that width.
 */
export function iconStrokeFor(size: number): number {
  if (size <= 12) return 2.25
  if (size <= 14) return 2
  if (size <= 24) return iconStroke
  return 1.6
}
export const iconLabelGap = 8 as const

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  '2xl': 40,
  '3xl': 48
} as const

export const motion = {
  fast: 0.12,
  normal: 0.18,
  slow: 0.28,
  spring: { type: 'spring' as const, stiffness: 420, damping: 32 }
} as const

export const typography = {
  fontSans: "'Inter Variable', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', sans-serif",
  fontMono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  largeTitle: { size: 28, weight: 600, lineHeight: 1.2 },
  pageTitle: { size: 20, weight: 500, lineHeight: 1.3 },
  sectionTitle: { size: 12, weight: 500, lineHeight: 1.4, letterSpacing: '0.03em' },
  cardTitle: { size: 13, weight: 500, lineHeight: 1.4 },
  body: { size: 13, weight: 400, lineHeight: 1.5 },
  caption: { size: 11, weight: 400, lineHeight: 1.4 }
} as const

export const elevation = {
  sm: 'none',
  md: 'none',
  lg: 'var(--ml-shadow-lg)',
  glass: 'var(--ml-glass-bg)'
} as const
