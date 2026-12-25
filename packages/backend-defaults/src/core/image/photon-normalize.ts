import {Effect, type Scope} from 'effect'
import photonWasm from './photon-wasm.node.js'
import type {Content as ImageContent, Limits} from '@conciv/backend-app-api/core/image'
import {causeFrom, imageErrors} from '@conciv/errors'

export type Photon = typeof import('@silvia-odwyer/photon-node')
export type Content = ImageContent & {readonly encoding: 'base64'}
export type Size = {
  readonly width: number
  readonly height: number
  readonly bytes: number
  readonly maxWidth: number
  readonly maxHeight: number
  readonly maxBytes: number
}
export type Result =
  | {readonly _tag: 'Unchanged'}
  | {readonly _tag: 'Content'; readonly content: Content}
  | {readonly _tag: 'DecodeError'}
  | ({readonly _tag: 'SizeError'} & Size)

const PNG_PASSTHROUGH_MAX_BASE64_BYTES = 384 * 1024
const SMALL_PNG_MAX_PIXELS = 256 * 256
const JPEG_QUALITIES: readonly [number, ...number[]] = [80, 70, 55, 40]

export const available = photonWasm !== ''

export const load = Effect.gen(function* () {
  if (!available) return yield* Effect.fail(imageErrors.WASM_UNAVAILABLE())
  return yield* Effect.tryPromise({
    try: () => import('@silvia-odwyer/photon-node'),
    catch: (cause) => imageErrors.RESIZER_UNAVAILABLE(causeFrom(cause)),
  })
})
type Encoder = readonly [mime: string, encode: () => Uint8Array]

const base64Length = (bytes: Uint8Array) => Math.ceil(bytes.length / 3) * 4

function hasTransparency(pixels: Uint8Array, width: number, height: number) {
  const columns = Math.min(64, width)
  const rows = Math.min(64, height)
  let transparent = 0
  for (let row = 0; row < rows; row++) {
    const y = Math.floor(((row + 0.5) * height) / rows)
    for (let column = 0; column < columns; column++) {
      const x = Math.floor(((column + 0.5) * width) / columns)
      if ((pixels[(y * width + x) * 4 + 3] ?? 255) < 250) transparent++
    }
  }
  return transparent / (columns * rows) > 0.05
}

export const normalize = Effect.fn('core.image.normalize')(function* (
  photon: Photon,
  content: Content,
  limits: Readonly<Limits>,
): Effect.fn.Return<Result, never, Scope.Scope> {
  const decoded = yield* Effect.acquireRelease(
    Effect.try({
      try: () => photon.PhotonImage.new_from_byteslice(Buffer.from(content.content, 'base64')),
      catch: (cause) => imageErrors.DECODE_FAILED({resource: content.mime, ...causeFrom(cause)}),
    }).pipe(Effect.catch(() => Effect.succeed(null))),
    (image) => Effect.sync(() => image?.free()),
  )
  if (!decoded) return {_tag: 'DecodeError'}
  const width = decoded.get_width()
  const height = decoded.get_height()
  const bytes = Buffer.byteLength(content.content, 'utf-8')
  const sizeError: Result = {
    _tag: 'SizeError',
    width,
    height,
    bytes,
    maxWidth: limits.maxWidth,
    maxHeight: limits.maxHeight,
    maxBytes: limits.maxBase64Bytes,
  }
  const fits = width <= limits.maxWidth && height <= limits.maxHeight && bytes <= limits.maxBase64Bytes
  const smallPng = bytes <= PNG_PASSTHROUGH_MAX_BASE64_BYTES || width * height <= SMALL_PNG_MAX_PIXELS
  if (fits && (!limits.autoResize || content.mime !== 'image/png' || smallPng)) return {_tag: 'Unchanged'}
  if (!limits.autoResize) return sizeError
  const transparent = content.mime !== 'image/jpeg' && hasTransparency(decoded.get_raw_pixels(), width, height)
  if (fits) {
    if (transparent) return {_tag: 'Unchanged'}
    const jpeg = decoded.get_bytes_jpeg(JPEG_QUALITIES[0])
    return base64Length(jpeg) < bytes
      ? {
          _tag: 'Content',
          content: {
            ...content,
            content: Buffer.from(jpeg).toString('base64'),
            encoding: 'base64',
            mime: 'image/jpeg',
          },
        }
      : {_tag: 'Unchanged'}
  }
  const scale = Math.min(1, limits.maxWidth / width, limits.maxHeight / height)
  const sizes = Array.from({length: 32}).reduce<Array<{width: number; height: number}>>((acc) => {
    const previous = acc.at(-1) ?? {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    }
    const next =
      acc.length === 0
        ? previous
        : {
            width: previous.width === 1 ? 1 : Math.max(1, Math.floor(previous.width * 0.75)),
            height: previous.height === 1 ? 1 : Math.max(1, Math.floor(previous.height * 0.75)),
          }
    return acc.some((item) => item.width === next.width && item.height === next.height) ? acc : [...acc, next]
  }, [])
  for (const size of sizes) {
    const found = yield* Effect.acquireUseRelease(
      Effect.sync(() =>
        size.width === width && size.height === height
          ? decoded
          : photon.resize(decoded, size.width, size.height, photon.SamplingFilter.Lanczos3),
      ),
      (resized) =>
        Effect.sync((): Result | null => {
          const pngEncoder: Encoder = ['image/png', () => resized.get_bytes()]
          const jpegEncoders = JPEG_QUALITIES.map((quality): Encoder => [
            'image/jpeg',
            () => resized.get_bytes_jpeg(quality),
          ])
          const pngFirst = transparent || size.width * size.height <= SMALL_PNG_MAX_PIXELS
          const encoders: Encoder[] = pngFirst ? [pngEncoder, ...jpegEncoders] : [...jpegEncoders, pngEncoder]
          for (const [mime, encode] of encoders) {
            const candidate = encode()
            if (base64Length(candidate) <= limits.maxBase64Bytes)
              return {
                _tag: 'Content',
                content: {...content, content: Buffer.from(candidate).toString('base64'), encoding: 'base64', mime},
              }
          }
          return null
        }),
      (resized) =>
        Effect.sync(() => {
          if (resized !== decoded) resized.free()
        }),
    )
    if (found) return found
  }
  return sizeError
}, Effect.scoped)
