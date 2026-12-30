import type { CSSProperties, JSX } from 'react'
import './brandName.css'

interface BrandNameProps {
  /** The element to render; a heading where the name titles a section. */
  as?: 'span' | 'h1' | 'h2'
  className?: string
  style?: CSSProperties
}

/** The product name, set as the wordmark. Write the name with this wherever it stands as the brand. */
export function BrandName({ as: Tag = 'span', className, style }: BrandNameProps): JSX.Element {
  return (
    <Tag className={className ? `ml-brand-name ${className}` : 'ml-brand-name'} style={style}>
      MagicLens
    </Tag>
  )
}
