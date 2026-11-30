import type {ReactNode} from 'react'
import {cn} from 'cn'
import {BRAND_COLOURS, brandAssetUrl, isDarkBackdrop, type BrandTone} from '@/lib/brand-assets'

export function BrandBackdrop({tone, className, children}: {tone: BrandTone; className?: string; children: ReactNode}) {
  const dark = isDarkBackdrop(tone)
  return (
    <div
      style={{backgroundColor: dark ? BRAND_COLOURS.charcoal : BRAND_COLOURS.cream}}
      className={cn(
        'grid place-items-center rounded-xl p-8 ring-1',
        dark ? 'ring-white/10' : 'ring-foreground/10',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function BrandImage({path, alt, className}: {path: string; alt: string; className?: string}) {
  return <img src={brandAssetUrl(path)} alt={alt} className={className} />
}
