import manifest from '@internal/brand/logos.json'
import {z} from 'zod'
import {siteErrors} from '@conciv/errors'

const BRAND_TONES = [
  'crimson',
  'mono',
  'charcoal',
  'cream',
  'white',
  'crimson-on-light',
  'crimson-on-dark',
  'mono-dark',
  'mono-light',
  'cream-on-crimson',
  'crimson-on-charcoal',
] as const

export type BrandTone = (typeof BRAND_TONES)[number]

const DARK_BACKDROP_TONES: ReadonlyArray<BrandTone> = [
  'cream',
  'white',
  'crimson-on-dark',
  'mono-light',
  'crimson-on-charcoal',
]

const brandManifestSchema = z.object({
  colours: z.object({
    crimson: z.string(),
    deep: z.string(),
    charcoal: z.string(),
    cream: z.string(),
    white: z.string(),
  }),
  files: z.array(
    z.object({
      path: z.string(),
      kind: z.string(),
      tone: z.enum(BRAND_TONES),
      layout: z.string(),
      size: z.string(),
      format: z.string(),
    }),
  ),
})

const logos = brandManifestSchema.parse(manifest)

export type BrandFile = (typeof logos.files)[number]

export const BRAND_COLOURS = logos.colours

export const LOGO_LAYOUTS = ['mark', 'landscape', 'stacked', 'wordmark'] as const
export const LOGO_FORMATS = ['svg', 'png'] as const

export type LogoLayout = (typeof LOGO_LAYOUTS)[number]
export type LogoFormat = (typeof LOGO_FORMATS)[number]

const LOGO_KINDS: ReadonlyArray<string> = ['mark', 'lockup']

const EMITTED_ASSET_URLS = import.meta.glob<string>('@brand-assets/**/*.{svg,png,ico}', {
  query: '?url&no-inline',
  eager: true,
  import: 'default',
})

const EMITTED_ASSET_ENTRIES = Object.entries(EMITTED_ASSET_URLS)

const ASSET_URL_BY_PATH: Record<string, string> = Object.fromEntries(
  logos.files.flatMap((file) => {
    const emitted = EMITTED_ASSET_ENTRIES.find(([key]) => key.endsWith(`/${file.path}`))
    if (!emitted) return []
    return [[file.path, emitted[1]]]
  }),
)

export function brandAssetUrl(path: string) {
  const url = ASSET_URL_BY_PATH[path]
  if (url) return url
  throw siteErrors.BRAND_ASSET_MISSING({path})
}

export const OG_DEFAULT_URL = brandAssetUrl('social/og-default-1200x630.png')
export const TWITTER_CARD_URL = brandAssetUrl('social/twitter-1200x600.png')
export const FAVICON_SVG_URL = brandAssetUrl('favicon/favicon.svg')
export const APPLE_TOUCH_ICON_URL = brandAssetUrl('favicon/apple-touch-icon.png')

function logoFiles(layout: LogoLayout, format: LogoFormat): BrandFile[] {
  return logos.files.filter(
    (file) => LOGO_KINDS.includes(file.kind) && file.layout === layout && file.format === format,
  )
}

export function logoTones(layout: LogoLayout, format: LogoFormat): BrandTone[] {
  return [...new Set(logoFiles(layout, format).map((file) => file.tone))]
}

export function resolveTone(layout: LogoLayout, format: LogoFormat, requested: BrandTone): BrandTone {
  const tones = logoTones(layout, format)
  if (tones.includes(requested)) return requested
  return tones[0] ?? requested
}

export function previewFile(layout: LogoLayout, tone: BrandTone): BrandFile | undefined {
  return logoFiles(layout, 'svg').find((file) => file.tone === tone)
}

export function downloadFiles(layout: LogoLayout, format: LogoFormat, tone: BrandTone): BrandFile[] {
  return logoFiles(layout, format).filter((file) => file.tone === tone)
}

export function isDarkBackdrop(tone: BrandTone) {
  return DARK_BACKDROP_TONES.includes(tone)
}

export function faviconIcons(): BrandFile[] {
  return logos.files.filter((file) => file.kind === 'favicon' && file.format !== 'webmanifest')
}

export function socialAssets(): BrandFile[] {
  return logos.files.filter((file) => file.kind === 'social')
}

const ACRONYMS: ReadonlyArray<string> = ['og', 'svg', 'png', 'ico']

function labelWord(word: string, index: number) {
  if (ACRONYMS.includes(word)) return word.toUpperCase()
  if (index > 0) return word
  return word.charAt(0).toUpperCase() + word.slice(1)
}

export function humanLabel(value: string) {
  return value.split('-').map(labelWord).join(' ')
}

export function fileLabel(path: string) {
  const stem = path
    .split('/')
    .at(-1)
    ?.replace(/\.[^.]+$/, '')
  return humanLabel(stem ?? path)
}
