import {Effect, Result} from 'effect'
import {z} from 'zod'
import type {DesignError} from '../errors/errors.js'
import {
  AN_IMAGE_FILL_EXPIRES,
  FIGMA_IMAGE_FILLS_CALL,
  FIGMA_IMAGES_CALL,
  FIGMA_REST_DESIGN_SOURCE,
  type FigmaApi,
} from '../figma/figma-api.js'
import {accountedNodes} from '../model/inventory.js'
import type {Component, RankedCatalog} from '../model/component.js'
import type {FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import type {DesignRef} from './schemas.js'
import {StatedRowSchema} from './stated.js'

const LocalEquivalentSchema = z.strictObject({
  names: z.literal('component'),
  matched: z.literal('name'),
  name: z.string().min(1),
  tier: z.enum(['kit', 'app']).nullable(),
  pkg: z.string().nullable(),
  file: z.string().nullable(),
  exported: z.string().min(1),
  importLine: z.string().min(1),
  renders: z.number().int().nonnegative(),
})

const ObtainsSchema = z.discriminatedUnion('obtains', [
  z.strictObject({
    obtains: z.literal('svg'),
    svg: z.string().min(1),
    bytes: z.number().int().positive(),
    designSource: z.string().min(1),
    call: z.string().min(1),
  }),
  z.strictObject({
    obtains: z.literal('url'),
    url: z.string().min(1),
    expires: z.string().min(1),
    reason: z.string().min(1),
    designSource: z.string().min(1),
    call: z.string().min(1),
  }),
  z.strictObject({
    obtains: z.literal('unobtained'),
    reason: z.string().min(1),
    designSource: z.string().min(1),
    call: z.string().min(1),
  }),
])

export const DrawnRowSchema = z.strictObject({
  source: z.enum(['design']),
  key: z.string().min(1),
  parentKey: z.string().min(1).nullable(),
  name: z.string(),
  kind: StatedRowSchema.shape.kind,
  draws: z.enum(['vector', 'image']),
  boxX: z.number(),
  boxY: z.number(),
  boxW: z.number(),
  boxH: z.number(),
  obtains: ObtainsSchema,
  local: LocalEquivalentSchema.nullable(),
  seq: z.number().int().nonnegative(),
})

export type DrawnRow = z.infer<typeof DrawnRowSchema>

type Obtains = z.infer<typeof ObtainsSchema>

const READ_FROM_THE_DESIGN = 'design' as const

const GRAPHIC = 'graphic'

const IMAGE_LAYER = 'image'

const FIRST = 0

const NOTHING = 0

const A_NODE_THE_RENDER_DID_NOT_PRODUCE =
  'Figma was asked to render this node on its own and produced no image of it at all, which is a node the render did not produce rather than a call that failed'

const AN_IMAGE_FILL_IS_A_DOWNLOAD =
  'Figma serves the original image behind an image fill as a download and never as markup, so this is the picture itself and not something to inline'

const NO_SUCH_IMAGE_FILL =
  'the design states an image fill at this node and the image fills of this file name no such reference, so Figma serves no original image for it'

const AN_EMPTY_EXPORT = 'Figma answered an export with no bytes in it'

const canonicalName = (name: string): string => name.toLowerCase().replaceAll(/[^a-z0-9]+/gu, '')

const byCanonicalName = (catalog: RankedCatalog): ReadonlyMap<string, Component> => {
  const held = new Map<string, Component>()
  for (const component of catalog.components) {
    const canonical = canonicalName(component.name)
    if (canonical !== '' && !held.has(canonical)) held.set(canonical, component)
  }
  return held
}

const localEquivalent = (input: {
  readonly named: ReadonlyMap<string, Component>
  readonly name: string
}): z.infer<typeof LocalEquivalentSchema> | null => {
  const found = input.named.get(canonicalName(input.name))
  if (found === undefined) return null
  return {
    names: 'component',
    matched: 'name',
    name: found.name,
    tier: found.tier,
    pkg: found.pkg,
    file: found.file,
    exported: found.exported,
    importLine: found.importLine,
    renders: found.renders,
  }
}

const imageReference = (node: FomNode): string | null => {
  const filled = node.fills.find((paint) => paint.layer === IMAGE_LAYER)
  if (filled !== undefined) return filled.source
  const stroked = node.stroke?.paints.find((paint) => paint.layer === IMAGE_LAYER)
  return stroked === undefined ? null : stroked.source
}

type Drawable = {
  readonly node: FomNode
  readonly parentKey: string | null
  readonly imageRef: string | null
}

const readDrawables = (tree: Tree<FomNode>): readonly Drawable[] =>
  accountedNodes({tree, region: tree.root.key}).flatMap((accounted): readonly Drawable[] => {
    if (accounted.role !== GRAPHIC) return []
    const node = accounted.key === tree.root.key ? tree.root : tree.byKey[accounted.key]
    return node === undefined ? [] : [{node, parentKey: accounted.parent, imageRef: imageReference(node)}]
  })

const asFill = (input: {readonly fills: Readonly<Record<string, string>>; readonly imageRef: string}): Obtains => {
  const url = input.fills[input.imageRef]
  const spoken = {designSource: FIGMA_REST_DESIGN_SOURCE, call: FIGMA_IMAGE_FILLS_CALL}
  if (url === undefined) return {obtains: 'unobtained', reason: NO_SUCH_IMAGE_FILL, ...spoken}
  return {obtains: 'url', url, expires: AN_IMAGE_FILL_EXPIRES, reason: AN_IMAGE_FILL_IS_A_DOWNLOAD, ...spoken}
}

const imageFills = (input: {
  readonly api: FigmaApi
  readonly design: DesignRef
  readonly drawn: readonly Drawable[]
}): Effect.Effect<(imageRef: string) => Obtains> => {
  const spoken = {designSource: FIGMA_REST_DESIGN_SOURCE, call: FIGMA_IMAGE_FILLS_CALL}
  if (!input.drawn.some((one) => one.imageRef !== null))
    return Effect.succeed(() => ({obtains: 'unobtained', reason: NO_SUCH_IMAGE_FILL, ...spoken}))
  return Effect.map(Effect.result(input.api.fills(input.design)), (read) =>
    Result.isFailure(read)
      ? () => ({obtains: 'unobtained', reason: read.failure.message, ...spoken})
      : (imageRef: string) => asFill({fills: read.success, imageRef}),
  )
}

const exported = (input: {
  readonly api: FigmaApi
  readonly design: DesignRef
  readonly node: string
}): Effect.Effect<Obtains> => {
  const spoken = {designSource: FIGMA_REST_DESIGN_SOURCE, call: FIGMA_IMAGES_CALL}
  return Effect.map(Effect.result(input.api.svg({file: input.design.file, node: input.node})), (read) => {
    if (Result.isFailure(read)) return {obtains: 'unobtained', reason: read.failure.message, ...spoken}
    if (read.success === null) return {obtains: 'unobtained', reason: A_NODE_THE_RENDER_DID_NOT_PRODUCE, ...spoken}
    const bytes = read.success.length
    if (bytes === NOTHING) return {obtains: 'unobtained', reason: AN_EMPTY_EXPORT, ...spoken}
    return {obtains: 'svg', svg: read.success, bytes, ...spoken}
  })
}

export const readDrawnRows = (input: {
  readonly tree: Tree<FomNode>
  readonly design: DesignRef
  readonly api: FigmaApi
  readonly catalog: RankedCatalog
}): Effect.Effect<readonly DrawnRow[], DesignError> =>
  Effect.gen(function* () {
    const drawn = readDrawables(input.tree)
    const named = byCanonicalName(input.catalog)
    const fills = yield* imageFills({api: input.api, design: input.design, drawn})
    return yield* Effect.forEach(
      drawn,
      (one, seq) =>
        Effect.map(
          one.imageRef === null
            ? exported({api: input.api, design: input.design, node: one.node.key})
            : Effect.succeed(fills(one.imageRef)),
          (obtains): DrawnRow => ({
            source: READ_FROM_THE_DESIGN,
            key: one.node.key,
            parentKey: one.parentKey,
            name: one.node.name,
            kind: one.node.kind,
            draws: one.imageRef === null ? 'vector' : 'image',
            boxX: one.node.box.x,
            boxY: one.node.box.y,
            boxW: one.node.box.w,
            boxH: one.node.box.h,
            obtains,
            local: localEquivalent({named, name: one.node.name}),
            seq: seq + FIRST,
          }),
        ),
      {concurrency: 'unbounded'},
    )
  })
