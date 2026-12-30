import {z} from 'zod'
import * as Rpc from '@conciv/protocol/schema/rpc'
import {FindingFactsSchema} from '../model/row.js'
import {RevisionSchema} from '../model/mapping.js'
import {DesignRefSchema, PageRefSchema} from '../tools/schemas.js'

export const OVERLAY_ROW_CEILING = 20_000

const BoxSchema = z.object({x: z.number(), y: z.number(), w: z.number(), h: z.number()})

export type Box = z.infer<typeof BoxSchema>

const OverlayLayerSchema = z.enum(['fom', 'dom', 'cssom', 'com', 'src'])

export type OverlayLayer = z.infer<typeof OverlayLayerSchema>

const PairStateSchema = z.enum(['matched', 'tentative', 'lost', 'orphan'])

const BoxlessSchema = z.enum(['dom-of-the-same-key', 'no-single-box', 'unread'])

const StatedSchema = z.enum(['paints', 'positions', 'paints-and-positions', 'passes-through', 'unread'])

export type Stated = z.infer<typeof StatedSchema>

const PaddingSchema = z.object({
  top: z.number().nullable(),
  right: z.number().nullable(),
  bottom: z.number().nullable(),
  left: z.number().nullable(),
})

const PositionsSchema = z.object({
  axis: z.enum(['row', 'column']),
  gap: z.number().nullable(),
  padding: PaddingSchema.nullable(),
  align: z.enum(['start', 'center', 'end', 'baseline', 'stretch']),
  justify: z.enum(['start', 'center', 'end', 'between', 'around']),
  wrap: z.boolean(),
  grow: z.boolean(),
})

export type Positions = z.infer<typeof PositionsSchema>

const nodeFacts = {
  key: z.string().min(1),
  name: z.string().nullable(),
  parentKey: z.string().nullable(),
  drawnAt: z.string().min(1).nullable(),
  reason: z.string().min(1).nullable(),
  findings: z.number().int().nonnegative(),
  violated: z.number().int().nonnegative(),
}

const pairedFacts = {
  pairedTo: z.string().min(1).nullable(),
  state: PairStateSchema.nullable(),
  confidence: z.number().nullable(),
  margin: z.number().nullable(),
}

const FomNodeViewSchema = z.strictObject({
  layer: z.literal('fom'),
  ...nodeFacts,
  ...pairedFacts,
  coverId: z.string().min(1).nullable(),
  coverLevel: z.number().int().nonnegative().nullable(),
  stated: BoxSchema.nullable(),
  states: StatedSchema,
  positions: PositionsSchema.nullable(),
  boxless: BoxlessSchema.nullable(),
  text: z.string().nullable(),
  unitKey: z.string().min(1).nullable(),
  sourceKey: z.string().min(1).nullable(),
  componentKey: z.string().min(1).nullable(),
})

const DomNodeViewSchema = z.strictObject({
  layer: z.literal('dom'),
  ...nodeFacts,
  text: z.string().nullable(),
  unitKey: z.string().min(1).nullable(),
})

const CssomNodeViewSchema = z.strictObject({
  layer: z.literal('cssom'),
  ...nodeFacts,
  ...pairedFacts,
})

const ComNodeViewSchema = z.strictObject({
  layer: z.literal('com'),
  ...nodeFacts,
  ...pairedFacts,
  sourceKey: z.string().min(1).nullable(),
})

const SrcNodeViewSchema = z.strictObject({
  layer: z.literal('src'),
  ...nodeFacts,
  element: z.string().min(1).nullable(),
  instanceKey: z.string().min(1).nullable(),
  instances: z.number().int().nonnegative(),
  namedBy: z.string().min(1).nullable(),
})

export type FomNodeView = z.infer<typeof FomNodeViewSchema>

export type DomNodeView = z.infer<typeof DomNodeViewSchema>

export type CssomNodeView = z.infer<typeof CssomNodeViewSchema>

export type ComNodeView = z.infer<typeof ComNodeViewSchema>

export type SrcNodeView = z.infer<typeof SrcNodeViewSchema>

export type PairedNodeView = FomNodeView | CssomNodeView | ComNodeView

export const OverlayNodeSchema = z.discriminatedUnion('layer', [
  FomNodeViewSchema,
  DomNodeViewSchema,
  CssomNodeViewSchema,
  ComNodeViewSchema,
  SrcNodeViewSchema,
])

export type OverlayNode = z.infer<typeof OverlayNodeSchema>

export const readDesignNode = (node: OverlayNode): FomNodeView | null => (node.layer === 'fom' ? node : null)

export const readPageNode = (node: OverlayNode): DomNodeView | null => (node.layer === 'dom' ? node : null)

export const readPaintedNode = (node: OverlayNode): CssomNodeView | null => (node.layer === 'cssom' ? node : null)

export const readInstanceNode = (node: OverlayNode): ComNodeView | null => (node.layer === 'com' ? node : null)

export const readSourceNode = (node: OverlayNode): SrcNodeView | null => (node.layer === 'src' ? node : null)

export const readPairedNode = (node: OverlayNode): PairedNodeView | null =>
  node.layer === 'dom' || node.layer === 'src' ? null : node

const OverlayRevisionSchema = z.object({
  revision: RevisionSchema,
  at: z.number().int(),
  pairsMatched: z.number().int().nonnegative(),
  pairsTentative: z.number().int().nonnegative(),
  pairsLost: z.number().int().nonnegative(),
  pairsOrphaned: z.number().int().nonnegative(),
  deltasReported: z.number().int().nonnegative().nullable(),
  deltasViolated: z.number().int().nonnegative().nullable(),
  designFile: z.string().min(1),
  designNode: z.string().min(1),
})

export type OverlayRevision = z.infer<typeof OverlayRevisionSchema>

const AnchorSchema = z.object({fomKey: z.string().min(1), fomBox: BoxSchema, domKey: z.string().min(1)})

export type Anchor = z.infer<typeof AnchorSchema>

const UnreadSchema = z.object({about: z.string().min(1), reason: z.string().min(1)})

export type OverlayUnread = z.infer<typeof UnreadSchema>

const ServedWidthSchema = z.object({asked: z.number().int(), from: z.number().int(), to: z.number().int()})

const SceneSchema = z.object({
  route: z.string().min(1),
  design: DesignRefSchema.nullable(),
  revision: RevisionSchema.nullable(),
  newest: RevisionSchema.nullable(),
  revisions: z.array(OverlayRevisionSchema),
  width: ServedWidthSchema.nullable(),
  anchor: AnchorSchema.nullable(),
  nodes: z.array(OverlayNodeSchema),
  findings: z.array(FindingFactsSchema),
  unread: z.array(UnreadSchema),
})

export type Scene = z.infer<typeof SceneSchema>

const OverlayStandingSchema = z.discriminatedUnion('stands', [
  z.object({stands: z.literal('unmoved'), revision: RevisionSchema, at: z.number().int().positive()}),
  z.object({
    stands: z.literal('moved'),
    revision: RevisionSchema,
    at: z.number().int().positive(),
    what: z.enum(['keys', 'page', 'design', 'content', 'unseen']),
    reason: z.string().min(1),
  }),
  z.object({stands: z.literal('superseded'), revision: RevisionSchema, held: RevisionSchema, reason: z.string()}),
  z.object({stands: z.literal('unchecked'), revision: RevisionSchema, reason: z.string().min(1)}),
  z.object({stands: z.literal('unpaired'), reason: z.string().min(1)}),
])

export type OverlayStanding = z.infer<typeof OverlayStandingSchema>

const PictureScaleSchema = z.discriminatedUnion('read', [
  z.object({read: z.literal('scale'), scale: z.number().positive()}),
  z.object({read: z.literal('unread'), reason: z.string().min(1)}),
])

const picturesWhat = {
  node: z.string().min(1),
  revision: RevisionSchema,
  region: z.string().min(1),
}

const PictureSchema = z.discriminatedUnion('pictured', [
  z.object({
    ...picturesWhat,
    pictured: z.literal('held'),
    picture: z.file(),
    pageKey: z.string().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    bytes: z.number().int().nonnegative(),
    at: z.number().int(),
    scale: PictureScaleSchema,
  }),
  z.object({...picturesWhat, pictured: z.literal('unpaired'), reason: z.string().min(1)}),
  z.object({...picturesWhat, pictured: z.literal('unchecked'), reason: z.string().min(1)}),
  z.object({...picturesWhat, pictured: z.literal('refused'), reason: z.string().min(1)}),
  z.object({...picturesWhat, pictured: z.literal('reclaimed'), reason: z.string().min(1), at: z.number().int()}),
  z.object({...picturesWhat, pictured: z.literal('unreadable'), reason: z.string().min(1)}),
])

export type NodePicture = z.infer<typeof PictureSchema>

const RevisedSchema = z.object({
  route: z.string().min(1),
  design: DesignRefSchema,
  revision: RevisionSchema,
  wrote: z.enum(['pairing', 'check']),
  at: z.number().int(),
})

export type Revised = z.infer<typeof RevisedSchema>

const Failed = z.object({code: z.string(), fix: z.string()})

const Refused = z.object({session: z.string()})

const failures = {DESIGN_FAILED: Failed, SESSION_REFUSED: Refused}

export const DesignOverlay = Rpc.define({
  id: 'design-experimental',
  methods: {
    scene: {
      input: z.object({
        route: z.string().min(1),
        design: DesignRefSchema.nullish(),
        revision: RevisionSchema.nullish(),
        width: z.number().int().positive(),
      }),
      output: SceneSchema,
      errors: failures,
    },
    picture: {
      input: z.object({
        route: z.string().min(1),
        design: DesignRefSchema,
        revision: RevisionSchema,
        node: z.string().min(1),
      }),
      output: PictureSchema,
      errors: failures,
    },
    standing: {
      input: z.object({
        session: z.string().min(1),
        route: z.string().min(1),
        design: DesignRefSchema,
        revision: RevisionSchema,
        page: PageRefSchema,
      }),
      output: OverlayStandingSchema,
      errors: failures,
    },
  },
  events: {
    revised: {schema: RevisedSchema},
  },
})
