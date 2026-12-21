import { Tooltip } from 'antd'

export type StatusBadgeVariant =
  | 'running'
  | 'pending'
  | 'failed'
  | 'unknown'
  | 'warning'
  | 'terminating'
  | 'crashloop'
  | 'imagepull'
  | 'info'
  | 'default'

type Tone = 'success' | 'pending' | 'warning' | 'danger' | 'info' | 'neutral'

const tone = (name: Tone, dot: Tone = name): { tone: Tone; bg: string; fg: string; dot: string } => ({
  tone: name,
  bg: `var(--ml-status-${name}-bg)`,
  fg: `var(--ml-status-${name}-fg)`,
  dot: `var(--ml-status-${dot}-solid)`
})

/**
 * One status mapping for the whole app, identical in all 19 themes:
 * Running/Ready = success (green), Pending/Progressing = pending (amber),
 * Warning/Degraded = warning (orange), Failed/CrashLoop/ImagePull = danger (red),
 * Informational = info (blue), Unknown = neutral (gray), Terminating = neutral with an orange dot.
 * Every badge pairs the color with a dot and a text label, never color alone.
 */
const VARIANT_STYLES: Record<StatusBadgeVariant, ReturnType<typeof tone>> = {
  running: tone('success'),
  pending: tone('pending'),
  info: tone('info'),
  warning: tone('warning'),
  failed: tone('danger'),
  crashloop: tone('danger'),
  imagepull: tone('danger'),
  terminating: tone('neutral', 'warning'),
  unknown: tone('neutral'),
  default: tone('neutral')
}

const SUCCESS = new Set(['ready', 'active', 'deployed', 'bound', 'succeeded', 'completed', 'available', 'healthy', 'synced', 'true'])
const WARNING_HINTS = ['warn', 'degraded', 'outofsync', 'evicted', 'pressure', 'suspended', 'backoff']

export function statusTextToVariant(text: string): StatusBadgeVariant {
  const t = text.toLowerCase().replace(/[\s_-]/g, '')
  // Specific Kubernetes reasons first, generic words after.
  if (t.includes('crashloop')) return 'crashloop'
  if (t.includes('imagepull') || t.includes('errimage') || t.includes('invalidimage')) return 'imagepull'
  if (t === 'terminating') return 'terminating'
  if (t === 'unknown') return 'unknown'
  if (t.includes('running') || SUCCESS.has(t)) return 'running'
  if (
    t.includes('fail') ||
    t.includes('error') ||
    t.includes('oomkilled') ||
    t === 'notready' ||
    t === 'lost' ||
    t === 'critical' ||
    t === 'false'
  ) {
    return 'failed'
  }
  if (WARNING_HINTS.some((hint) => t.includes(hint))) return 'warning'
  if (
    t.includes('pending') ||
    t.includes('progress') ||
    t.includes('waiting') ||
    t.includes('creating') ||
    t.includes('initializing') ||
    t.includes('scheduling') ||
    t.includes('updating')
  ) {
    return 'pending'
  }
  // Uninstalled, Paused, SchedulingDisabled and anything unrecognised stay neutral.
  return 'default'
}

export function antColorToVariant(color: string): StatusBadgeVariant {
  switch (color) {
    case 'green':
    case 'success':
      return 'running'
    case 'gold':
      return 'pending'
    case 'orange':
    case 'warning':
      return 'warning'
    case 'red':
    case 'error':
      return 'failed'
    case 'blue':
    case 'processing':
      return 'info'
    default:
      return 'default'
  }
}

interface StatusBadgeProps {
  label: string
  variant?: StatusBadgeVariant
  detail?: string
  size?: 'sm' | 'md'
}

export function StatusBadge({ label, variant = 'default', detail, size = 'sm' }: StatusBadgeProps): React.JSX.Element {
  const style = VARIANT_STYLES[variant]
  const badge = (
    <span
      className={`ml-status-badge ml-status-badge--${size}`}
      data-tone={style.tone}
      style={
        {
          '--ml-badge-bg': style.bg,
          '--ml-badge-fg': style.fg,
          '--ml-badge-dot': style.dot
        } as React.CSSProperties
      }
    >
      <span className="ml-status-badge-dot" aria-hidden />
      <span className="ml-status-badge__label">{label}</span>
    </span>
  )
  if (!detail) return badge
  return <Tooltip title={detail}>{badge}</Tooltip>
}
