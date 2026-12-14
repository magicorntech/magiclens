import type { LucideIcon, LucideProps } from 'lucide-react'
import { iconSize, iconStrokeFor } from '../../design-system/tokens'

export type IconVariant = 'default' | 'toolbar' | 'action' | 'detail' | 'micro'

export interface IconProps extends Omit<LucideProps, 'ref' | 'size'> {
  icon: LucideIcon
  /** Explicit pixel size — overrides variant when set. */
  size?: number
  /** Preset: default 20, toolbar 18, action 16, detail 14, micro 12. */
  variant?: IconVariant
}

const VARIANT_SIZE: Record<IconVariant, number> = {
  default: iconSize.default,
  toolbar: iconSize.toolbar,
  action: iconSize.action,
  detail: iconSize.detail,
  micro: iconSize.micro
}

/** Lucide-only icon wrapper: consistent size, a size-matched stroke (iconStrokeFor), theme color.
 *  Don't pass a thinner strokeWidth to small icons; it is what made them look faded. */
export function Icon({
  icon: Lucide,
  size,
  variant = 'default',
  strokeWidth,
  strokeLinecap = 'round',
  strokeLinejoin = 'round',
  color = 'currentColor',
  ...props
}: IconProps): React.JSX.Element {
  const px = size ?? VARIANT_SIZE[variant]
  return (
    <Lucide
      size={px}
      strokeWidth={strokeWidth ?? iconStrokeFor(px)}
      strokeLinecap={strokeLinecap}
      strokeLinejoin={strokeLinejoin}
      color={color}
      aria-hidden
      {...props}
    />
  )
}
