import {env} from 'cloudflare:workers'
import {siteErrors} from '@conciv/errors'
import {OG_FONT_FAMILY} from './og-template'

type FontWeight = 400 | 700

type FontFile = {
  assetPath: string
  weight: FontWeight
}

type OgFont = {
  name: string
  data: Uint8Array
  weight: FontWeight
}

const FONT_FILES: FontFile[] = [
  {assetPath: '/fonts/BricolageGrotesque-Regular.ttf', weight: 400},
  {assetPath: '/fonts/BricolageGrotesque-Bold.ttf', weight: 700},
]

async function fetchFontFile(assetPath: string, requestUrl: string): Promise<Uint8Array> {
  const response = await env.ASSETS.fetch(new URL(assetPath, requestUrl))
  if (!response.ok) {
    throw siteErrors.OG_FONT_NOT_LOADED({path: assetPath, httpStatus: response.status})
  }
  return new Uint8Array(await response.arrayBuffer())
}

export async function loadOgFonts(requestUrl: string): Promise<OgFont[]> {
  return Promise.all(
    FONT_FILES.map(async (file) => ({
      name: OG_FONT_FAMILY,
      data: await fetchFontFile(file.assetPath, requestUrl),
      weight: file.weight,
    })),
  )
}
