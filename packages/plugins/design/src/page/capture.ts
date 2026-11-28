import type {PageCapture} from '@conciv/frontend-plugin-api/page'
import {Context, Effect, Layer, Schema} from 'effect'
import type {EvlogError} from 'evlog'
import {causeFrom, designErrors} from '../errors/errors.js'
import type {ShotsInput} from '../model/live.js'
import type {LiveMachine} from './live-machine.js'
import {PageMachine} from './page-machine.js'

type ShotNode = ShotsInput['nodes'][number]

export type Shot = {
  readonly image: string
  readonly reference: string | null
  readonly width: number
  readonly height: number
}

export interface CaptureShape {
  readonly page: (
    doc: Document,
    size: LiveMachine.Size,
    exclude: readonly string[],
  ) => Effect.Effect<string, EvlogError>
  readonly node: (doc: Document, node: ShotNode) => Effect.Effect<Shot, EvlogError>
  readonly hash: (text: string) => Effect.Effect<string, EvlogError>
  readonly picture: (url: string, width: number, height: number) => Effect.Effect<string, EvlogError>
}

export const Capture = Context.Service<CaptureShape>('@conciv/plugin-design/Capture')

const PNG = 'image/png'

function captureFailed(cause: unknown) {
  return designErrors.PAGE({
    detail: `the page could not be captured: ${cause instanceof Error ? cause.message : String(cause)}`,
    ...causeFrom(cause),
  })
}

function attempt<A>(run: (signal: AbortSignal) => PromiseLike<A>) {
  return Effect.tryPromise({try: run, catch: captureFailed})
}

function imageAt(url: string) {
  return Effect.callback<HTMLImageElement, EvlogError>((resume) => {
    const image = new Image()
    const loaded = () => resume(Effect.succeed(image))
    const failed = () => resume(Effect.fail(designErrors.PAGE({detail: `the image ${url} did not load`})))
    image.addEventListener('load', loaded, {once: true})
    image.addEventListener('error', failed, {once: true})
    image.src = url
    return Effect.sync(() => {
      image.removeEventListener('load', loaded)
      image.removeEventListener('error', failed)
    })
  })
}

function pngUrl(source: CanvasImageSource, width: number, height: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')?.drawImage(source, 0, 0, width, height)
  return canvas.toDataURL(PNG)
}

function loadedPng(info: {src?: string; width?: number; height?: number}) {
  return Effect.gen(function* () {
    if (info.src === undefined) return yield* Effect.fail(designErrors.PAGE({detail: 'snapdom gave no image to load'}))
    const image = yield* imageAt(info.src)
    return pngUrl(
      image,
      PageMachine.drawnSize(image.naturalWidth, info.width),
      PageMachine.drawnSize(image.naturalHeight, info.height),
    )
  })
}

function fallbackURL(info: {src?: string; width?: number; height?: number}): Promise<string> {
  return Effect.runPromise(loadedPng(info))
}

function backgroundColors(doc: Document): string[] {
  const view = doc.defaultView
  if (view === null) return []
  return [doc.documentElement, doc.body].flatMap((element) =>
    element === null ? [] : [view.getComputedStyle(element).backgroundColor],
  )
}

function composited(blob: Blob, doc: Document, size: LiveMachine.Size) {
  return Effect.gen(function* () {
    const bitmap = yield* attempt(() => createImageBitmap(blob))
    const canvas = new OffscreenCanvas(size.width, size.height)
    const context = canvas.getContext('2d')
    if (context !== null) {
      context.fillStyle = PageMachine.canvasBackground(backgroundColors(doc))
      context.fillRect(0, 0, size.width, size.height)
      context.drawImage(bitmap, 0, 0)
    }
    bitmap.close()
    return yield* attempt(() => canvas.convertToBlob({type: PNG}))
  })
}

function base64(blob: Blob) {
  return Effect.map(
    attempt(() => blob.arrayBuffer()),
    (buffer) => Schema.encodeSync(Schema.Uint8ArrayFromBase64)(new Uint8Array(buffer)),
  )
}

export const captureLayer = (readCapture: () => PageCapture) =>
  Layer.effect(Capture)(
    Effect.gen(function* () {
      const library = yield* Effect.cached(attempt(() => import('@zumer/snapdom')))

      const page = (doc: Document, size: LiveMachine.Size, exclude: readonly string[]) =>
        Effect.gen(function* () {
          const {snapdom} = yield* library
          const capture = readCapture()
          const shot = yield* attempt(() =>
            snapdom(doc.documentElement, {
              dpr: 1,
              exclude: [...exclude, ...(capture.exclude === '' ? [] : [capture.exclude])],
              excludeMode: 'remove',
              embedFonts: true,
              fallbackURL,
              plugins: [...capture.plugins],
            }),
          )
          const blob = yield* attempt(() => shot.toBlob({format: 'png'}))
          return yield* base64(yield* composited(blob, doc, size))
        })

      const node = (doc: Document, shotNode: ShotNode) =>
        Effect.gen(function* () {
          const {snapdom} = yield* library
          const element = doc.querySelector(shotNode.selector)
          if (element === null)
            return yield* Effect.fail(
              designErrors.PAGE({detail: `no element matches ${shotNode.selector} in the mirror`}),
            )
          const {width, height} = PageMachine.shotSize(shotNode)
          const shot = yield* attempt(() => snapdom(element, {dpr: shotNode.scale, embedFonts: true, fallbackURL}))
          const canvas = yield* attempt(() => shot.toCanvas())
          const reference =
            shotNode.reference === undefined
              ? null
              : PageMachine.dataUrlBody(pngUrl(yield* imageAt(shotNode.reference), width, height))
          return {
            image: PageMachine.dataUrlBody(pngUrl(canvas, width, height)),
            reference,
            width,
            height,
          } satisfies Shot
        })

      const hash = (text: string) =>
        Effect.map(
          attempt(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
          (digest) => Schema.encodeSync(Schema.Uint8ArrayFromHex)(new Uint8Array(digest)),
        )

      const picture = (url: string, width: number, height: number) =>
        Effect.map(imageAt(url), (image) => PageMachine.dataUrlBody(pngUrl(image, width, height)))

      return {page, node, hash, picture} satisfies CaptureShape
    }),
  )
