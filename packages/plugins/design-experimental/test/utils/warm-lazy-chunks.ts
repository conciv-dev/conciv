import interLatinVariable from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'

const INTER = 'Inter'

const EVERY_WEIGHT = '100 900'

const ANY_SIZE = `400 16px '${INTER}'`

const unserved = (reason: string): Error => new Error(`the journeys' browser could not be served ${INTER}: ${reason}`)

const readAsDataUri = (blob: Blob): Promise<string> =>
  new Promise((settle, fail) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => settle(String(reader.result)))
    reader.addEventListener('error', () => fail(reader.error ?? unserved('the face would not decode')))
    reader.readAsDataURL(blob)
  })

const faceRule = (source: string): string =>
  `@font-face {font-family: '${INTER}'; font-style: normal; font-weight: ${EVERY_WEIGHT}; src: url(${source}) format('woff2');}`

const serveTheStatedTypeface = async (doc: Document): Promise<void> => {
  const response = await fetch(interLatinVariable)
  if (!response.ok) throw unserved(`the test server answered ${String(response.status)} for ${interLatinVariable}`)
  const sheet = doc.createElement('style')
  sheet.textContent = faceRule(await readAsDataUri(await response.blob()))
  doc.head.append(sheet)
  await doc.fonts.load(ANY_SIZE)
}

export default function warmBrowserDocument(): Promise<void> {
  return serveTheStatedTypeface(document)
}
