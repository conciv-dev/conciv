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
import {namesLayerKind} from '../figma/mcp-metadata.js'
import {accountedNodes} from '../model/inventory.js'
import {canonicalName, type AvailableComponent, type Component, type RankedCatalog} from '../model/component.js'
import type {FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import {beyondChance, MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import {readLogRatio} from '../pairing/weights.js'
import type {ImageStore} from '../services/images.js'
import {AssetOpensSchema, type AssetOpens, type DesignRef} from './schemas.js'
import {StatedRowSchema} from './stated.js'

const AN_INLINE_SVG_CEILING = 4096

const LocalEquivalentSchema = z.strictObject({
  names: z.enum(['component', 'export']),
  matched: z.literal('name'),
  name: z.string().min(1),
  tier: z.enum(['kit', 'app']).nullable(),
  pkg: z.string().nullable(),
  version: z.string().nullable(),
  file: z.string().nullable(),
  exported: z.string().min(1).nullable(),
  importLine: z.string().min(1).nullable(),
  renders: z.number().int().nonnegative().nullable(),
})

const ObtainsSchema = z.discriminatedUnion('obtains', [
  z.strictObject({
    obtains: z.literal('svg'),
    svg: z.string().min(1).max(AN_INLINE_SVG_CEILING),
    bytes: z.number().int().positive().max(AN_INLINE_SVG_CEILING),
    designSource: z.string().min(1),
    call: z.string().min(1),
  }),
  z.strictObject({
    obtains: z.literal('file'),
    opens: AssetOpensSchema,
    bytes: z.number().int().positive(),
    reason: z.string().min(1),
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
  refusedLocal: LocalEquivalentSchema.pick({names: true, name: true, pkg: true})
    .extend({reason: z.string().min(1)})
    .nullable(),
  seq: z.number().int().nonnegative(),
})

export type DrawnRow = z.infer<typeof DrawnRowSchema>

type Obtains = z.infer<typeof ObtainsSchema>

const READ_FROM_THE_DESIGN = 'design' as const

const GRAPHIC = 'graphic'

const IMAGE_LAYER = 'image'

const NOTHING = 0

const A_NODE_THE_RENDER_DID_NOT_PRODUCE =
  'Figma was asked to render this node on its own and produced no image of it at all, which is a node the render did not produce rather than a call that failed'

const AN_IMAGE_FILL_IS_A_DOWNLOAD =
  'Figma serves the original image behind an image fill as a download and never as markup, so this is the picture itself and not something to inline'

const NO_SUCH_IMAGE_FILL =
  'the design states an image fill at this node and the image fills of this file name no such reference, so Figma serves no original image for it'

const AN_EMPTY_EXPORT = 'Figma answered an export with no bytes in it'

const AN_EXPORT_PAST_THE_CEILING = `this export is longer than the ${String(AN_INLINE_SVG_CEILING)} bytes a row inlines, which an export carrying a photograph is, so the bytes are kept in the store the check keeps its pictures in and the row names the file they are in rather than a string every boundary between here and the caller is free to cut`

const A_DRAWING_IS_SVG = 'svg' as const

const DRAWN_BY_FIGMA = {kind: 'rendered', designSource: FIGMA_REST_DESIGN_SOURCE} as const

const byCanonicalName = (catalog: RankedCatalog): ReadonlyMap<string, Component> => {
  const held = new Map<string, Component>()
  for (const component of catalog.components) {
    const canonical = canonicalName(component.name)
    if (canonical !== '' && !held.has(canonical)) held.set(canonical, component)
  }
  return held
}

const NAME_FLOOR = beyondChance(MEASURED_TOLERANCES.asymmetry.missingCost)

const localEquivalent = (input: {
  readonly candidate: Component | AvailableComponent | undefined
  readonly canonical: string
  readonly draws: DrawnRow['draws']
  readonly occurrences: number
  readonly total: number
}): Pick<DrawnRow, 'local' | 'refusedLocal'> => {
  const {candidate, canonical, draws, occurrences, total} = input
  if (candidate === undefined) return {local: null, refusedLocal: null}
  const {name, pkg, version, exported, importLine} = candidate
  const inUse = candidate.standing === 'in-use'
  const names = inUse ? 'component' : 'export'
  const refuse = (reason: string): Pick<DrawnRow, 'local' | 'refusedLocal'> => ({
    local: null,
    refusedLocal: {names, name, pkg, reason},
  })
  if (namesLayerKind(canonical)) return refuse('A Figma layer type alone does not identify a component.')
  if (draws === 'image' && pkg === 'lucide-react')
    return refuse('The design uses an image fill and this package supplies vector icons.')
  const chance = total > 1 ? (occurrences - 1) / (total - 1) : 0
  if (readLogRatio(1, chance) <= NAME_FLOOR)
    return refuse(
      `${String(occurrences)} of ${String(total)} assets share this name, so a match by name alone is too common.`,
    )
  return {
    local: {
      names,
      matched: 'name',
      name,
      pkg,
      version,
      exported,
      importLine,
      ...(inUse
        ? {tier: candidate.tier, file: candidate.file, renders: candidate.renders}
        : {tier: 'kit', file: null, renders: null}),
    },
    refusedLocal: null,
  }
}

const imageReference = (node: FomNode): string | null => {
  const filled = node.fills.find((paint) => paint.layer === IMAGE_LAYER)
  if (filled !== undefined) return filled.source
  const stroked = node.stroke?.paints.find((paint) => paint.layer === IMAGE_LAYER)
  return stroked === undefined ? null : stroked.source
}

type Drawable = {
  readonly canonical: string
  readonly node: FomNode
  readonly parentKey: string | null
  readonly imageRef: string | null
}

const readDrawables = (tree: Tree<FomNode>): readonly Drawable[] =>
  accountedNodes({tree, region: tree.root.key}).flatMap((accounted): readonly Drawable[] => {
    if (accounted.role !== GRAPHIC) return []
    const node = accounted.key === tree.root.key ? tree.root : tree.byKey[accounted.key]
    if (node === undefined) return []
    return [{node, canonical: canonicalName(node.name), parentKey: accounted.parent, imageRef: imageReference(node)}]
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
  readonly pictures: ImageStore
  readonly node: FomNode
}): Effect.Effect<Obtains> => {
  const spoken = {designSource: FIGMA_REST_DESIGN_SOURCE, call: FIGMA_IMAGES_CALL}
  return Effect.gen(function* obtainWhatTheDesignDraws() {
    const read = yield* Effect.result(input.api.svg({file: input.design.file, node: input.node.key}))
    if (Result.isFailure(read)) return {obtains: 'unobtained', reason: read.failure.message, ...spoken}
    if (read.success === null) return {obtains: 'unobtained', reason: A_NODE_THE_RENDER_DID_NOT_PRODUCE, ...spoken}
    const drawing = new TextEncoder().encode(read.success)
    const bytes = drawing.length
    if (bytes === NOTHING) return {obtains: 'unobtained', reason: AN_EMPTY_EXPORT, ...spoken}
    if (bytes <= AN_INLINE_SVG_CEILING) return {obtains: 'svg', svg: read.success, bytes, ...spoken}
    const kept = yield* Effect.result(
      input.pictures.keepDrawing({
        design: {file: input.design.file, node: input.node.key},
        bytes: drawing,
        format: A_DRAWING_IS_SVG,
        width: Math.ceil(input.node.box.w),
        height: Math.ceil(input.node.box.h),
        producer: DRAWN_BY_FIGMA,
      }),
    )
    const opens: AssetOpens = Result.isFailure(kept) ? {opens: 'unread', reason: kept.failure.message} : kept.success
    return {obtains: 'file', opens, bytes, reason: AN_EXPORT_PAST_THE_CEILING, ...spoken}
  })
}

export const readDrawnRows = (input: {
  readonly tree: Tree<FomNode>
  readonly design: DesignRef
  readonly api: FigmaApi
  readonly pictures: ImageStore
  readonly catalog: RankedCatalog
  readonly available: (names: readonly string[]) => Effect.Effect<readonly AvailableComponent[]>
}): Effect.Effect<readonly DrawnRow[], DesignError> =>
  Effect.gen(function* () {
    const drawn = readDrawables(input.tree)
    const byName = Map.groupBy(drawn, (one) => one.canonical)
    const named = byCanonicalName(input.catalog)
    const unnamed = drawn.flatMap((one) => (named.has(one.canonical) ? [] : [one.node.name]))
    const offered = yield* input.available(unnamed)
    const available = new Map(offered.map((one): [string, AvailableComponent] => [canonicalName(one.name), one]))
    const fills = yield* imageFills({api: input.api, design: input.design, drawn})
    return yield* Effect.forEach(
      drawn,
      (one, seq) => {
        const {canonical} = one
        const draws = one.imageRef === null ? 'vector' : 'image'
        return Effect.map(
          one.imageRef === null
            ? exported({api: input.api, design: input.design, pictures: input.pictures, node: one.node})
            : Effect.succeed(fills(one.imageRef)),
          (obtains): DrawnRow => ({
            source: READ_FROM_THE_DESIGN,
            key: one.node.key,
            parentKey: one.parentKey,
            name: one.node.name,
            kind: one.node.kind,
            draws,
            boxX: one.node.box.x,
            boxY: one.node.box.y,
            boxW: one.node.box.w,
            boxH: one.node.box.h,
            obtains,
            ...localEquivalent({
              candidate: named.get(canonical) ?? available.get(canonical),
              canonical,
              draws,
              occurrences: byName.get(canonical)?.length ?? 1,
              total: drawn.length,
            }),
            seq,
          }),
        )
      },
      {concurrency: 'unbounded'},
    )
  })
