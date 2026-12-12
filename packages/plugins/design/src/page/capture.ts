import type {PageCapture} from '@conciv/frontend-plugin-api/page'
import {Schema} from 'effect'
import {once} from 'es-toolkit'
import {causeFrom, designErrors} from '../errors/errors.js'
import type {ShotsInput} from '../model/live.js'
import type {LiveMachine} from './live-machine.js'
import {waitFor} from './mirror.js'
import {PageMachine} from './page-machine.js'

type ShotNode = ShotsInput['nodes'][number]

export type Shot = {
  readonly image: string
  readonly reference: string | null
  readonly width: number
  readonly height: number
}

export type Capture = {
  readonly page: (doc: Document, size: LiveMachine.Size, exclude: readonly string[]) => Promise<string>
  readonly node: (doc: Document, node: ShotNode, signal: AbortSignal) => Promise<Shot>
  readonly hash: (text: string) => Promise<string>
  readonly picture: (url: string, width: number, height: number, signal: AbortSignal) => Promise<string>
}

const PNG = 'image/png'

function captureFailed(cause: unknown) {
  return designErrors.PAGE({
    detail: `the page could not be captured: ${cause instanceof Error ? cause.message : String(cause)}`,
    ...causeFrom(cause),
  })
}

async function attempt<A>(run: () => PromiseLike<A>): Promise<A> {
  try {
    return await run()
  } catch (cause) {
    throw captureFailed(cause)
  }
}

async function imageAt(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  const image = new Image()
  const failed = {value: false}
  await waitFor(signal, (done) => {
    const errored = () => {
      failed.value = true
      done()
    }
    image.addEventListener('load', done, {once: true})
    image.addEventListener('error', errored, {once: true})
    image.src = url
    return () => {
      image.removeEventListener('load', done)
      image.removeEventListener('error', errored)
    }
  })
  if (failed.value) throw designErrors.PAGE({detail: `the image ${url} did not load`})
  return image
}

function pngUrl(source: CanvasImageSource, width: number, height: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')?.drawImage(source, 0, 0, width, height)
  return canvas.toDataURL(PNG)
}

async function fallbackURL(info: {src?: string; width?: number; height?: number}): Promise<string> {
  if (info.src === undefined) throw designErrors.PAGE({detail: 'snapdom gave no image to load'})
  const image = await imageAt(info.src, new AbortController().signal)
  return pngUrl(
    image,
    PageMachine.drawnSize(image.naturalWidth, info.width),
    PageMachine.drawnSize(image.naturalHeight, info.height),
  )
}

function backgroundColors(doc: Document): string[] {
  const view = doc.defaultView
  if (view === null) return []
  return [doc.documentElement, doc.body].flatMap((element) =>
    element === null ? [] : [view.getComputedStyle(element).backgroundColor],
  )
}

async function composited(blob: Blob, doc: Document, size: LiveMachine.Size): Promise<Blob> {
  const bitmap = await attempt(() => createImageBitmap(blob))
  const canvas = new OffscreenCanvas(size.width, size.height)
  const context = canvas.getContext('2d')
  if (context !== null) {
    context.fillStyle = PageMachine.canvasBackground(backgroundColors(doc))
    context.fillRect(0, 0, size.width, size.height)
    context.drawImage(bitmap, 0, 0)
  }
  bitmap.close()
  return attempt(() => canvas.convertToBlob({type: PNG}))
}

async function base64(blob: Blob): Promise<string> {
  const buffer = await attempt(() => blob.arrayBuffer())
  return Schema.encodeSync(Schema.Uint8ArrayFromBase64)(new Uint8Array(buffer))
}

export function createCapture(readCapture: () => PageCapture): Capture {
  const library = once(() => attempt(() => import('@zumer/snapdom')))

  const page = async (doc: Document, size: LiveMachine.Size, exclude: readonly string[]) => {
    const {snapdom} = await library()
    const capture = readCapture()
    const shot = await attempt(() =>
      snapdom(doc.documentElement, {
        dpr: 1,
        exclude: [...exclude, ...(capture.exclude === '' ? [] : [capture.exclude])],
        excludeMode: 'remove',
        embedFonts: true,
        fallbackURL,
        plugins: [...capture.plugins],
      }),
    )
    const blob = await attempt(() => shot.toBlob({format: 'png'}))
    return base64(await composited(blob, doc, size))
  }

  const node = async (doc: Document, shotNode: ShotNode, signal: AbortSignal): Promise<Shot> => {
    const {snapdom} = await library()
    const element = doc.querySelector(shotNode.selector)
    if (element === null) throw designErrors.PAGE({detail: `no element matches ${shotNode.selector} in the mirror`})
    const {width, height} = PageMachine.shotSize(shotNode)
    const shot = await attempt(() => snapdom(element, {dpr: shotNode.scale, embedFonts: true, fallbackURL}))
    const canvas = await attempt(() => shot.toCanvas())
    const reference =
      shotNode.reference === undefined
        ? null
        : PageMachine.dataUrlBody(pngUrl(await imageAt(shotNode.reference, signal), width, height))
    return {image: PageMachine.dataUrlBody(pngUrl(canvas, width, height)), reference, width, height}
  }

  const hash = async (text: string) => {
    const digest = await attempt(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
    return Schema.encodeSync(Schema.Uint8ArrayFromHex)(new Uint8Array(digest))
  }

  const picture = async (url: string, width: number, height: number, signal: AbortSignal) =>
    PageMachine.dataUrlBody(pngUrl(await imageAt(url, signal), width, height))

  return {page, node, hash, picture}
}
