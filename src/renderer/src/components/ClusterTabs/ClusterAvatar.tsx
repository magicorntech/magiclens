import { Avatar } from 'antd'
import { Layers } from 'lucide-react'
import { CLOUD_PROVIDER_LABELS, detectCloudProvider } from '@shared/cloudProvider'
import { CLOUD_PROVIDER_ICONS } from '../../icons/cloudProviderIcons'
import { Icon } from '../ui/Icon'
import { readableOn } from '../../theme/colorUtils'

interface ClusterAvatarProps {
  logoUrl?: string
  /** Used when the cluster has no custom logo and the kubeconfig is not a known cloud. */
  fallbackLogoUrl?: string
  name: string
  size?: number
  /**
   * Fallback-tile background when there's no logo. Defaults to the theme accent, but a cluster
   * nested under a coloured workspace should use *that* colour — otherwise every logo-less
   * avatar in the sidebar renders the same flat theme-accent tile regardless of which workspace
   * it belongs to, which is indistinguishable from a workspace that has no colour set at all.
   */
  accentColor?: string
  contextName?: string
  endpoint?: string
  /** Extra kubeconfig strings (exec plugin, auth-provider) used only for cloud detection. */
  hints?: string
  /**
   * When false, skip inferred AWS/GCP/Azure badges and fall through to fallbackLogoUrl / letter.
   * Sidebar "show icons" should match workspace tiles, not cloud-provider marks.
   */
  cloudIcon?: boolean
}

export function ClusterAvatar({
  logoUrl,
  fallbackLogoUrl,
  name,
  size = 32,
  accentColor,
  contextName,
  endpoint,
  hints,
  cloudIcon = true
}: ClusterAvatarProps): React.JSX.Element {
  // Prefer an explicit / workspace fallback logo over inferred cloud badges — sidebar
  // "show icons" inherits the workspace mark for logo-less clusters; cloud icons were
  // jumping ahead and showing AWS/GCP/Azure tiles instead.
  const provider =
    !cloudIcon || logoUrl || fallbackLogoUrl
      ? null
      : detectCloudProvider(endpoint, contextName, name, hints)
  const src = logoUrl || fallbackLogoUrl || (provider ? CLOUD_PROVIDER_ICONS[provider] : undefined)
  const style: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: 0,
    flexShrink: 0,
    overflow: 'hidden'
  }

  if (src) {
    if (provider) {
      return (
        <span
          className={`ml-cluster-avatar ml-cluster-avatar--${provider}`}
          // The CSS insets the logo by a share of this size. A percentage padding would be a share
          // of the *container's* width instead, which in a wide table swallows the whole logo.
          style={{ ...style, '--ml-avatar-size': `${size}px` } as React.CSSProperties}
          title={CLOUD_PROVIDER_LABELS[provider]}
        >
          <img src={src} alt="" width={size} height={size} draggable={false} />
        </span>
      )
    }
    return (
      <Avatar
        src={src}
        size={size}
        shape="square"
        style={{ ...style, background: 'transparent' }}
      />
    )
  }

  const initial = name.trim().charAt(0).toUpperCase()
  // The letter takes whichever ink reads on the tile: workspace colors can be light or dark,
  // and the theme accent has its own onPrimary ink.
  const tileHex = accentColor && /^#[0-9a-f]{6}$/i.test(accentColor.trim()) ? accentColor.trim() : null
  const ink = tileHex ? readableOn(tileHex, ['#FFFFFF', '#0B1220']) : 'var(--ml-on-primary)'
  return (
    <Avatar
      size={size}
      shape="square"
      style={{ ...style, backgroundColor: accentColor || 'var(--ml-primary)', color: ink }}
    >
      {initial || <Icon icon={Layers} size={size * 0.45} />}
    </Avatar>
  )
}
