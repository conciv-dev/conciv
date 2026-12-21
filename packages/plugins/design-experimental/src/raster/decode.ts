import {Effect} from 'effect'
import {designErrors} from '../errors/errors.js'
import type {Pixels} from './raster.js'

export type Photon = typeof import('@silvia-odwyer/photon-node')

type PhotonImage = InstanceType<Photon['PhotonImage']>

const MAGIC: readonly (readonly [string, readonly number[]])[] = [
  ['png', [0x89, 0x50, 0x4e, 0x47]],
  ['jpeg', [0xff, 0xd8, 0xff]],
  ['gif', [0x47, 0x49, 0x46, 0x38]],
  ['bmp', [0x42, 0x4d]],
  ['tiff', [0x49, 0x49, 0x2a, 0x00]],
  ['tiff', [0x4d, 0x4d, 0x00, 0x2a]],
]

const BRANDS: readonly (readonly [string, string])[] = [
  ['heic', 'heic'],
  ['heix', 'heic'],
  ['mif1', 'heif'],
  ['msf1', 'heif'],
  ['avif', 'avif'],
]

const CONTAINER_HEAD = 12

const BRAND_TAG_AT = 4

const BRAND_AT = 8

const RIFF = 'RIFF'

const WEBP = 'WEBP'

const FTYP = 'ftyp'

const UNKNOWN = 'an unknown format'

export const sniffedFormat = (bytes: Uint8Array): string => {
  const magic = MAGIC.find(([, signature]) => signature.every((value, index) => bytes[index] === value))
  if (magic !== undefined) return magic[0]
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, CONTAINER_HEAD))
  if (head.startsWith(RIFF) && head.slice(BRAND_AT, CONTAINER_HEAD) === WEBP) return WEBP.toLowerCase()
  if (head.slice(BRAND_TAG_AT, BRAND_AT) !== FTYP) return UNKNOWN
  return BRANDS.find(([brand]) => brand === head.slice(BRAND_AT, CONTAINER_HEAD))?.[1] ?? UNKNOWN
}

const released = (source: PhotonImage): Pixels => {
  const pixels = {width: source.get_width(), height: source.get_height(), data: source.get_raw_pixels()}
  source.free()
  return pixels
}

export const loadPhoton = Effect.tryPromise({
  try: (): Promise<Photon> => import('@silvia-odwyer/photon-node'),
  catch: (cause) => designErrors.IMAGE_UNREADABLE({file: '@silvia-odwyer/photon-node', detail: String(cause)}),
})

export const decodeImage = (input: {readonly bytes: Uint8Array; readonly file: string}) =>
  Effect.gen(function* () {
    const photon = yield* loadPhoton
    return yield* Effect.try({
      try: () => released(photon.PhotonImage.new_from_byteslice(input.bytes)),
      catch: () => designErrors.IMAGE_FORMAT({file: input.file, format: sniffedFormat(input.bytes)}),
    })
  })
