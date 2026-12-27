import {z} from 'zod'

export const ShotProducerSchema = z.union([
  z.literal('unknown'),
  z.object({kind: z.enum(['painted', 'rendered']), designSource: z.string().min(1)}),
  z.object({kind: z.literal('page'), implementation: z.literal('snapdom')}),
])

const ComparisonInput = z.object({digest: z.string().min(1), producer: ShotProducerSchema})

export const AssetProducerSchema = z.union([
  ShotProducerSchema,
  z.object({
    kind: z.literal('difference'),
    implementation: z.literal('pixelmatch'),
    page: ComparisonInput,
    design: ComparisonInput,
  }),
])

export type AssetProducer = z.infer<typeof AssetProducerSchema>

const PNG_SIGNATURE: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

const HEADER_BYTES = 24

const WIDTH_AT = 16

const HEIGHT_AT = 20

const NO_PIXELS = 0

export type Shot = {
  readonly producer: z.infer<typeof ShotProducerSchema>
  readonly bytes: Uint8Array
  readonly width: number
  readonly height: number
  readonly scale: number
}

type Size = {readonly width: number; readonly height: number}

export const readPngSize = (bytes: Uint8Array): Size | null => {
  if (bytes.length < HEADER_BYTES) return null
  if (PNG_SIGNATURE.some((byte, at) => bytes[at] !== byte)) return null
  const header = new DataView(bytes.buffer, bytes.byteOffset, HEADER_BYTES)
  const width = header.getUint32(WIDTH_AT)
  const height = header.getUint32(HEIGHT_AT)
  return width === NO_PIXELS || height === NO_PIXELS ? null : {width, height}
}
