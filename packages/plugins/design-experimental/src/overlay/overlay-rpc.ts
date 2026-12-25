import * as Rpc from '@conciv/protocol/schema/rpc'
import {z} from 'zod'
import {FindingFactsSchema} from '../model/row.js'
import {RevisionSchema} from '../model/mapping.js'
import {DesignRefSchema, PageRefSchema} from '../tools/schemas.js'

export const OVERLAY_ROW_CEILING = 20_000

const BoxSchema = z.object({x: z.number(), y: z.number(), w: z.number(), h: z.number()})

export type Box = z.infer<typeof BoxSchema>

const OverlayLayerSchema = z.enum(['fom', 'dom', 'cssom', 'com'])

export type OverlayLayer = z.infer<typeof OverlayLayerSchema>

const PairStateSchema = z.enum(['matched', 'tentative', 'lost', 'orphan'])

const BoxlessSchema = z.enum(['dom-of-the-same-key', 'no-single-box', 'unread'])

const StatedSchema = z.enum(['paints', 'positions', 'paints-and-positions', 'passes-through', 'unread'])

export type Stated = z.infer<typeof StatedSchema>

const OverlayNodeSchema = z.object({
  layer: OverlayLayerSchema,
  key: z.string().min(1),
  name: z.string().nullable(),
  parentKey: z.string().nullable(),
  stated: BoxSchema.nullable(),
  states: StatedSchema.nullable(),
  boxless: BoxlessSchema.nullable(),
  drawnAt: z.string().min(1).nullable(),
  pairedTo: z.string().min(1).nullable(),
  state: PairStateSchema.nullable(),
  confidence: z.number().nullable(),
  margin: z.number().nullable(),
  reason: z.string().min(1).nullable(),
  text: z.string().nullable(),
  unitKey: z.string().min(1).nullable(),
  sourceKey: z.string().min(1).nullable(),
  findings: z.number().int().nonnegative(),
  violated: z.number().int().nonnegative(),
})

export type OverlayNode = z.infer<typeof OverlayNodeSchema>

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

const StandingSchema = z.discriminatedUnion('stands', [
  z.object({stands: z.literal('unmoved'), revision: RevisionSchema, at: z.number().int().positive()}),
  z.object({
    stands: z.literal('moved'),
    revision: RevisionSchema,
    at: z.number().int().positive(),
    what: z.enum(['keys', 'page', 'design', 'content']),
    reason: z.string().min(1),
  }),
  z.object({stands: z.literal('superseded'), revision: RevisionSchema, held: RevisionSchema, reason: z.string()}),
  z.object({stands: z.literal('unchecked'), revision: RevisionSchema, reason: z.string().min(1)}),
  z.object({stands: z.literal('unpaired'), reason: z.string().min(1)}),
])

export type Standing = z.infer<typeof StandingSchema>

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
    standing: {
      input: z.object({
        session: z.string().min(1),
        route: z.string().min(1),
        design: DesignRefSchema,
        revision: RevisionSchema,
        page: PageRefSchema,
      }),
      output: StandingSchema,
      errors: failures,
    },
  },
  events: {},
})
