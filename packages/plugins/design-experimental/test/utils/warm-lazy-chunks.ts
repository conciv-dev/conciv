import interLatinVariable from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?inline'

const INTER = 'Inter'

const EVERY_WEIGHT = '100 900'

async function serveTheStatedTypeface(fonts: FontFaceSet): Promise<void> {
  const inter = new FontFace(INTER, `url(${interLatinVariable})`, {weight: EVERY_WEIGHT})
  fonts.add(await inter.load())
}

export default function warmBrowserDocument(): Promise<void> {
  return serveTheStatedTypeface(document.fonts)
}
