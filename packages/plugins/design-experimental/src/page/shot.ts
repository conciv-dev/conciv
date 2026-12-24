import type {PageCapture} from '@conciv/frontend-plugin-api/page'
import {z} from 'zod'
import {readKeyedElements, type KeyedElement} from './keys.js'
import {CONCIV_UI, type PageElement} from './walk.js'

export const SHOT_OPERATION = 'design-experimental.shot'

export const ShotInputSchema = z.strictObject({
  key: z.string().min(1),
  scale: z.number().positive().nullable(),
})

export type ShotInput = z.infer<typeof ShotInputSchema>

export const ShotReplySchema = z.strictObject({
  image: z.string().min(1),
  scale: z.number().positive(),
  devicePixelRatio: z.number().positive(),
})

export type ShotReply = z.infer<typeof ShotReplySchema>

export type ShotTools = {readonly capture: PageCapture}

const BASE64_CHUNK = 0x8000

const NOTHING = 0

const ONE = 1

const NO_EXCLUDE = ''

const elementAt = (root: PageElement, key: string): PageElement | null => {
  const found = (node: KeyedElement): PageElement | null =>
    node.key === key
      ? node.element
      : node.children.reduce<PageElement | null>((hit, child) => hit ?? found(child), null)
  return found(readKeyedElements(root))
}

const base64 = (bytes: Uint8Array): string => {
  const chunks = Array.from({length: Math.ceil(bytes.length / BASE64_CHUNK)}, (_unused, index) =>
    String.fromCharCode(...bytes.subarray(index * BASE64_CHUNK, (index + ONE) * BASE64_CHUNK)),
  )
  return btoa(chunks.join(''))
}

export const shotPage = async (input: ShotInput, tools: ShotTools): Promise<ShotReply> => {
  const devicePixelRatio = window.devicePixelRatio > NOTHING ? window.devicePixelRatio : ONE
  const scale = input.scale ?? devicePixelRatio
  const element = elementAt(document.body, input.key)
  if (element === null) throw new Error(`no element in this page carries the key ${input.key}`)
  const {snapdom} = await import('@zumer/snapdom')
  const taken = await snapdom(element, {
    dpr: scale,
    exclude: [CONCIV_UI, ...(tools.capture.exclude === NO_EXCLUDE ? [] : [tools.capture.exclude])],
    excludeMode: 'remove',
    embedFonts: true,
    plugins: [...tools.capture.plugins],
  })
  const blob = await taken.toBlob({format: 'png'})
  const bytes = new Uint8Array(await blob.arrayBuffer())
  if (bytes.length === NOTHING) throw new Error(`the region at ${input.key} rasterised to no bytes`)
  return {image: base64(bytes), scale, devicePixelRatio}
}
