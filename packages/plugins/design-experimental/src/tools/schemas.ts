import {z} from 'zod'
import {StandsSchema} from '../model/check.js'
import {PropShapeSchema} from '../model/nodes.js'
import {UnexpressibleSchema} from './unexpressible.js'
import {FomRefusalSchema} from '../identity/fom-sites.js'
import {ComponentRankSchema} from '../model/component.js'
import {UnevaluableSchema} from '../figma/fom-at-width.js'
import {CoverSchema, EdgeRelationSchema} from '../model/edge.js'
import {WidthBandSchema, WidthRunSchema} from '../page/intervals.js'
import {type Hint, HintKindSchema, HintSchema} from '../hints/hint.js'
import {NOTHING_IN_THE_BAND, PAST_THE_DEADLINE} from '../pairing/governs.js'
import {type DesignRef, DesignRefSchema, type Ref, RefSchema} from '../model/ref.js'
import {AnswersSchema, FigmaNodesDocumentSchema, TaggedSchema} from '../figma/figma-schema.js'
import {
  cutByTransport,
  PAGE_REPLY_LIMIT,
  ServedFrameSchema,
  UnreachedSchema,
  UnreadSchema,
  type Unserved,
  UnservedSchema,
} from '../model/tree.js'

export const RegionSchema = RefSchema.extend({model: z.literal('fom')})

export type Region = z.infer<typeof RegionSchema>

const VerdictSchema = z.enum(['broken', 'disputed', 'unsettled', 'not-yet', 'done'])

export type Verdict = z.infer<typeof VerdictSchema>

export {DesignRefSchema}

export type {DesignRef}

export const PageRefSchema = z.object({tab: z.string().trim().min(1), route: z.string().min(1)})

export type PageRef = z.infer<typeof PageRefSchema>

const SourcePlaceSchema = z.strictObject({
  file: z.string().trim().min(1),
  line: z.number().int().positive(),
  column: z.number().int().nonnegative(),
  component: z.string().trim().min(1),
  props: z.array(PropShapeSchema),
})

export type SourcePlace = z.infer<typeof SourcePlaceSchema>

export const PlacedComponentSchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('named'),
    name: z.string().trim().min(1),
    importLine: z.string().trim().min(1).nullable(),
    specifier: z.string().trim().min(1),
    exported: z.string().trim().min(1).nullable(),
    relation: EdgeRelationSchema,
    confidence: z.number(),
    rank: ComponentRankSchema,
    renders: z.number().int().nonnegative(),
  }),
  z.strictObject({
    state: z.literal('stale'),
    key: z.string().min(1),
    relation: EdgeRelationSchema,
    confidence: z.number(),
  }),
])

export type PlacedComponent = z.infer<typeof PlacedComponentSchema>

export const SourcedTargetSchema = z.strictObject({
  target: RefSchema,
  source: SourcePlaceSchema.nullable(),
  component: PlacedComponentSchema.nullable(),
  unread: z.string().min(1).nullable(),
})

export type SourcedTarget = z.infer<typeof SourcedTargetSchema>

const DocumentSchema = z.union([TaggedSchema, AnswersSchema, FigmaNodesDocumentSchema])

export const PastedSchema = z
  .unknown()
  .refine(
    (value) => DocumentSchema.safeParse(value).success,
    'Pass the Figma MCP answers verbatim or a Figma nodes document.',
  )

export type Pasted = z.infer<typeof PastedSchema>

const IntervalFindingsSchema = z.strictObject({
  design: DesignRefSchema,
  governs: WidthBandSchema,
  interval: WidthRunSchema,
  width: z.number().int().nonnegative(),
  hints: z.array(HintSchema),
  unexpressible: z.array(UnexpressibleSchema),
  unevaluable: z.array(UnevaluableSchema),
})

export type IntervalFindings = z.infer<typeof IntervalFindingsSchema>

const AccountedRoleSchema = z.enum(['text', 'graphic', 'surface', 'group'])

export type AccountedRole = z.infer<typeof AccountedRoleSchema>

const AccountedStateSchema = z.enum(['on-page', 'covered', 'unmatched', 'unchecked'])

export type AccountedState = z.infer<typeof AccountedStateSchema>

const AccountedIdentitySchema = z.enum(['paired', 'unmatched', 'unchecked'])

export type AccountedIdentity = z.infer<typeof AccountedIdentitySchema>

const CoversSchema = z.strictObject({
  units: z.number().int().nonnegative(),
  interval: WidthRunSchema,
  width: z.number().int().nonnegative(),
})

export type Covers = z.infer<typeof CoversSchema>

const whatWasNeverCheckedNamesNoWidth = (row: {state: AccountedState; at: readonly number[]}) =>
  row.state !== 'unchecked' || row.at.length === 0

const UNCHECKED_NAMES_NO_WIDTH =
  'a row that says nothing was established about it names no width it was established at, because a width beside an unchecked state reads as a claim it does not make'

const whatDischargedNothingCoversNothing = (row: {state: AccountedState; covers: Covers | null}) =>
  row.covers === null || row.state !== 'unchecked'

const COVERS_STANDS_ON_A_PICTURE =
  'a row whose picture discharged the units beneath it was itself pictured, so it does not also say that nothing was established about it'

const AccountedSchema = z
  .strictObject({
    frame: DesignRefSchema,
    key: z.string().min(1),
    parent: z.string().min(1).nullable(),
    name: z.string(),
    role: AccountedRoleSchema,
    units: z.number().int().positive(),
    state: AccountedStateSchema,
    identity: AccountedIdentitySchema,
    at: z.array(z.number().int().nonnegative()),
    covers: CoversSchema.nullable(),
  })
  .refine(whatWasNeverCheckedNamesNoWidth, UNCHECKED_NAMES_NO_WIDTH)
  .refine(whatDischargedNothingCoversNothing, COVERS_STANDS_ON_A_PICTURE)

export type Accounted = z.infer<typeof AccountedSchema>

const A_DECLARATION_OF_A_FRAME = {frame: DesignRefSchema.nullable()}

const onlyWhatNoDesignStatesNamesNoFrame = (row: {says: string; frame: DesignRef | null}) =>
  (row.frame === null) === (row.says === 'absent')

const A_DECLARATION_NAMES_THE_FRAME_IT_WAS_READ_AGAINST =
  'a declaration names the frame whose design it was read against, and only absent names none, because absent is what no design this call read holds a node for'

const DeclaredSchema = z
  .discriminatedUnion('says', [
    z.strictObject({
      ...A_DECLARATION_OF_A_FRAME,
      says: z.literal('corroborated'),
      design: z.string().min(1),
      node: z.string().min(1),
      confidence: z.number(),
      margin: z.number(),
    }),
    z.strictObject({
      ...A_DECLARATION_OF_A_FRAME,
      says: z.literal('contradicted'),
      design: z.string().min(1),
      node: z.string().min(1),
      paired: z.string().min(1).nullable(),
      elsewhere: z.string().min(1).nullable(),
      reason: z.string().min(1),
    }),
    z.strictObject({
      ...A_DECLARATION_OF_A_FRAME,
      says: z.literal('absent'),
      design: z.string().min(1),
      node: z.string().min(1),
      reason: z.string().min(1),
    }),
    z.strictObject({
      ...A_DECLARATION_OF_A_FRAME,
      says: z.literal('unrendered'),
      design: z.string().min(1),
      site: z.string().min(1),
      reason: z.string().min(1),
    }),
    z.strictObject({
      ...A_DECLARATION_OF_A_FRAME,
      says: z.literal('unclaimed'),
      design: z.string().min(1),
      node: z.string().min(1),
      place: z.string().min(1).nullable(),
      failed: FomRefusalSchema,
      why: z.string().min(1),
    }),
  ])
  .refine(onlyWhatNoDesignStatesNamesNoFrame, A_DECLARATION_NAMES_THE_FRAME_IT_WAS_READ_AGAINST)

export type Declared = z.infer<typeof DeclaredSchema>

const UnpairedSchema = RefSchema.extend({frame: DesignRefSchema})

const ClaimantSchema = z.strictObject({
  frame: DesignRefSchema,
  design: z.string().min(1),
  confidence: z.number(),
})

const ONE_FRAME = 1

const anOverclaimedSeatNamesMoreThanOneFrame = (row: {by: readonly {frame: DesignRef}[]}) =>
  new Set(row.by.map((one) => `${one.frame.file}|${one.frame.node}`)).size > ONE_FRAME

const AN_OVERCLAIMED_SEAT_NAMES_THE_FRAMES_THAT_CLAIM_IT =
  'an overclaimed seat names at least two frames, because one frame claiming an element twice is a node-shared refusal of that frame and not a contest between designs, and two frames of one design drawn at two widths govern no width in common and contest nothing'

const OverclaimedSchema = z
  .strictObject({
    at: RefSchema,
    by: z.array(ClaimantSchema),
    reason: z.string().min(1),
  })
  .refine(anOverclaimedSeatNamesMoreThanOneFrame, AN_OVERCLAIMED_SEAT_NAMES_THE_FRAMES_THAT_CLAIM_IT)

export type Overclaimed = z.infer<typeof OverclaimedSchema>

const UnansweredSchema = z.strictObject({
  design: DesignRefSchema,
  governs: WidthBandSchema,
  reason: z.enum([NOTHING_IN_THE_BAND, PAST_THE_DEADLINE]),
})

export type Unanswered = z.infer<typeof UnansweredSchema>

const NOTHING = 0

const SAMPLING =
  'measured lists the sampled widths returned. With the same layout, viewport and design frame widths, get and check select the same widths. See unserved for gaps and transportCut for readings that did not fit.'

const WidthsSchema = z.object({
  measured: z.array(z.number().int().positive()),
  sampling: z.literal(SAMPLING),
  transportCut: z.array(UnservedSchema.extend({reason: z.literal(PAGE_REPLY_LIMIT)})),
  unserved: z.array(UnservedSchema.refine((one) => !cutByTransport(one))),
})

export const readWidths = (
  readings: readonly {readonly width: number}[],
  unserved: readonly Unserved[],
): z.infer<typeof WidthsSchema> => ({
  measured: readings.map((reading) => Math.round(reading.width)),
  sampling: SAMPLING,
  transportCut: unserved.filter(cutByTransport),
  unserved: unserved.filter((one) => !cutByTransport(one)),
})

const THE_PIXEL_PASS = 'pixels'

export const pixelPassPending = (region: Region): Ref => ({model: 'fom', key: `${THE_PIXEL_PASS}:${region.key}`})

const namesThePixelPass = (ref: {readonly key: string}): boolean => ref.key.startsWith(`${THE_PIXEL_PASS}:`)

const nothingPendingWhenNothingIsOutstanding = (answer: {
  measured: readonly number[]
  unserved: readonly unknown[]
  transportCut: readonly unknown[]
  unanswered?: readonly unknown[]
  unreached: readonly unknown[]
  pending: readonly {readonly key: string}[]
}) =>
  answer.pending.every(namesThePixelPass) ||
  answer.measured.length === NOTHING ||
  answer.unserved.length > NOTHING ||
  answer.transportCut.length > NOTHING ||
  (answer.unanswered !== undefined && (answer.unanswered.length > NOTHING || answer.unreached.length > NOTHING))

const NOTHING_OUTSTANDING_MEANS_NOTHING_PENDING =
  'an answer with readings and no outstanding widths or pairings lists nothing pending but the pixel pass, which is work of its own and outstanding whatever the widths did'

const theUncomparedPixelPassIsPending = (answer: {
  region: Region
  pixels: {compared: unknown}
  pending: readonly {readonly key: string}[]
}) => answer.pixels.compared !== null || answer.pending.some((ref) => ref.key === pixelPassPending(answer.region).key)

const A_PASS_THAT_COMPARED_NOTHING_IS_PENDING =
  'a check whose pixel pass compared nothing names that pass in pending, because pairs and unexplained are then empty for want of the measurement and a reader of two zeroes would take them for a region nothing differed in'

export const GET_TOOL = 'design_get'

export const CHECK_TOOL = 'design_check'

const readHintRuns = (hints: readonly Hint[]): readonly string[] =>
  hints.flatMap((hint) => (hint.kind === 'setup' ? [hint.run] : []))

const namesNoCall = (tool: string, runs: readonly string[]): boolean => runs.every((run) => !run.includes(tool))

const A_HINT_NAMES_WHAT_TO_DO_NEXT =
  'a hint names what a reader can do next, and never the call that carried it, which reads the same answer back'

const getHintsNameNoCallOfTheirOwn = (answer: {intervals: readonly {readonly hints: readonly Hint[]}[]}) =>
  namesNoCall(
    GET_TOOL,
    answer.intervals.flatMap((interval) => readHintRuns(interval.hints)),
  )

const checkHintsNameNoCallOfTheirOwn = (answer: {
  departures: readonly Hint[]
  intervals: readonly {readonly hints: readonly Hint[]}[]
  readings: readonly {readonly seen: readonly {readonly hint: Hint}[]}[]
}) =>
  namesNoCall(CHECK_TOOL, [
    ...readHintRuns(answer.departures),
    ...answer.intervals.flatMap((interval) => readHintRuns(interval.hints)),
    ...readHintRuns(answer.readings.flatMap((group) => group.seen.map((seen) => seen.hint))),
  ])

export type ReadUnsent = z.infer<typeof ReadUnsentSchema>

export const ENTRIES_OF_A_PAGE = 4
export const MOST_ENTRIES = 1000
const ReachedBySchema = z.enum(['findings', 'unexplained', 'limit', 'unreachable'])
export type ReachedBy = z.infer<typeof ReachedBySchema>

const ReadUnsentFieldSchema = z.enum([
  'unexpressible',
  'intervals',
  'intervals.hints',
  'intervals.unexpressible',
  'intervals.unevaluable',
  'places',
  'accounted',
  'declared',
  'unpaired',
  'overclaimed',
])

export type ReadUnsentField = z.infer<typeof ReadUnsentFieldSchema>

const ReadUnsentSchema = z.strictObject({
  field: ReadUnsentFieldSchema,
  held: z.number().int().nonnegative(),
  left: z.number().int().positive(),
  reach: ReachedBySchema,
})

export const GetInputSchema = z.object({
  design: z.union([z.string().trim().min(1), z.array(z.string().trim().min(1)).min(1)]),
  page: PageRefSchema.nullable(),
  region: RegionSchema.nullable(),
  document: PastedSchema.nullish(),
  recall: z.boolean().nullable().default(null),
  reread: z.boolean().nullable().default(null),
  repair: z.boolean().nullable().default(null),
  limit: z.number().int().positive().max(MOST_ENTRIES).nullish(),
})

const everyFactUnreadNamesItsFrame = (answer: {unread: readonly {frame?: DesignRef}[]}) =>
  answer.unread.every((one) => one.frame !== undefined)

const AN_UNREAD_FACT_NAMES_THE_FRAME_IT_WAS_ASKED_OF =
  'an entry of unread names the frame whose design source could not read it, because one call reads several frames and a pooled list of reasons says nothing about which of them wants its own calls'

export const GetOutputSchema = z
  .object({
    design: DesignRefSchema,
    regions: z.array(z.object({region: RegionSchema, verdict: VerdictSchema})),
    unsent: z.array(ReadUnsentSchema),
    unexpressible: z.array(UnexpressibleSchema),
    intervals: z.array(IntervalFindingsSchema),
    places: z.array(SourcedTargetSchema),
    accounted: z.array(AccountedSchema),
    declared: z.array(DeclaredSchema),
    unpaired: z.array(UnpairedSchema),
    overclaimed: z.array(OverclaimedSchema),
    ...WidthsSchema.shape,
    unanswered: z.array(UnansweredSchema),
    pending: z.array(RefSchema),
    unreached: z.array(UnreachedSchema),
    unread: z.array(UnreadSchema),
    served: z.array(ServedFrameSchema).readonly(),
  })
  .refine(nothingPendingWhenNothingIsOutstanding, NOTHING_OUTSTANDING_MEANS_NOTHING_PENDING)
  .refine(
    (answer) =>
      !answer.unanswered.some((frame) => frame.reason === PAST_THE_DEADLINE) ||
      answer.pending.some((ref) => ref.model === 'fom'),
    'a page pairing that timed out leaves design nodes pending',
  )
  .refine(getHintsNameNoCallOfTheirOwn, A_HINT_NAMES_WHAT_TO_DO_NEXT)
  .refine(everyFactUnreadNamesItsFrame, AN_UNREAD_FACT_NAMES_THE_FRAME_IT_WAS_ASKED_OF)

export type GetOutput = z.infer<typeof GetOutputSchema>

const LookLevelSchema = z.enum(['asset', 'shot', 'screen'])

export type LookLevel = z.infer<typeof LookLevelSchema>

const LookedBoxSchema = z.strictObject({x: z.number(), y: z.number(), w: z.number(), h: z.number()})

const LookedDifferenceSchema = z.strictObject({
  level: LookLevelSchema,
  target: RefSchema.nullable(),
  design: RefSchema.nullable(),
  box: LookedBoxSchema,
  expectedByChance: z.number(),
})

export type LookedDifference = z.infer<typeof LookedDifferenceSchema>

const LookedUnreadSchema = z.strictObject({
  level: LookLevelSchema,
  at: RefSchema.nullable(),
  reason: z.string().min(1),
})

const DigestSchema = z.string().min(1)

const PicturedSchema = z.discriminatedUnion('pictured', [
  z.strictObject({
    pictured: z.literal('crops'),
    page: DigestSchema,
    design: DigestSchema,
    difference: DigestSchema,
    alike: z.boolean(),
  }),
  z.strictObject({
    pictured: z.literal('sides'),
    page: DigestSchema,
    design: DigestSchema,
    reason: z.string().min(1),
  }),
  z.strictObject({pictured: z.literal('unread'), reason: z.string().min(1)}),
])

export type Pictured = z.infer<typeof PicturedSchema>

export const PicturedKindSchema = z.enum(PicturedSchema.def.options.map((option) => option.shape.pictured.value))

const PicturesHeldSchema = z.discriminatedUnion('held', [
  z.strictObject({held: z.literal('folder'), folder: z.string().min(1), suffix: z.string().min(1)}),
  z.strictObject({held: z.literal('unread'), reason: z.string().min(1)}),
])

export type PicturesHeld = z.infer<typeof PicturesHeldSchema>

export const AssetOpensSchema = z.discriminatedUnion('opens', [
  z.strictObject({opens: z.literal('file'), path: z.string().min(1)}),
  z.strictObject({opens: z.literal('reclaimed'), at: z.number().int(), reason: z.string().min(1)}),
  z.strictObject({opens: z.literal('unread'), reason: z.string().min(1)}),
])

export type AssetOpens = z.infer<typeof AssetOpensSchema>

const PicturesKeptSchema = z.discriminatedUnion('kept', [
  z.strictObject({kept: z.literal('asked'), took: z.enum(['fresh', 'stored'])}),
  z.strictObject({kept: z.literal('none')}),
])

export type PicturesKept = z.infer<typeof PicturesKeptSchema>

const LookedInsetsSchema = z.strictObject({
  top: z.number(),
  right: z.number(),
  bottom: z.number(),
  left: z.number(),
})

const GrewSchema = z.discriminatedUnion('grew', [
  z.strictObject({grew: z.literal('nothing'), reason: z.string().min(1)}),
  z.strictObject({grew: z.literal('whole'), outside: LookedInsetsSchema, reason: z.string().min(1)}),
  z.strictObject({
    grew: z.literal('short'),
    outside: LookedInsetsSchema,
    held: LookedInsetsSchema,
    reason: z.string().min(1),
  }),
  z.strictObject({
    grew: z.literal('unstated'),
    outside: LookedInsetsSchema,
    unstated: z.array(z.string().min(1)).readonly(),
    reason: z.string().min(1),
  }),
])

const LookedCutSchema = z.discriminatedUnion('sides', [
  z.strictObject({
    sides: z.literal('both'),
    inPage: LookedBoxSchema,
    inDesign: LookedBoxSchema,
    grew: GrewSchema,
  }),
  z.strictObject({sides: z.literal('page'), inPage: LookedBoxSchema, reason: z.string().min(1)}),
])

export type LookedCut = z.infer<typeof LookedCutSchema>

export const RegisteredSchema = z.discriminatedUnion('put', [
  z.strictObject({
    put: z.literal('measured'),
    dx: z.number().int(),
    dy: z.number().int(),
    atZero: z.number().int().nonnegative(),
    atOffset: z.number().int().nonnegative(),
  }),
  z.strictObject({
    put: z.literal('unlike'),
    dx: z.number().int(),
    dy: z.number().int(),
    atZero: z.number().int().nonnegative(),
    atOffset: z.number().int().nonnegative(),
    agreeing: z.number().nonnegative().lte(1),
    apart: z.number().nonnegative().lte(1),
    reason: z.string().min(1),
  }),
  z.strictObject({put: z.literal('unread'), reason: z.string().min(1)}),
])

export type Registered = z.infer<typeof RegisteredSchema>

const LookedPairSchema = z.strictObject({
  level: LookLevelSchema,
  target: RefSchema,
  design: RefSchema,
  box: LookedBoxSchema,
  cut: LookedCutSchema,
  pixels: z.number().int().nonnegative(),
  differing: z.number().int().nonnegative(),
  excluded: z.number().int().nonnegative().nullable(),
  pictures: PicturedSchema,
  registered: RegisteredSchema,
})

const LookedSideSchema = z.strictObject({
  target: RefSchema,
  design: RefSchema,
  box: LookedBoxSchema,
  grew: GrewSchema,
  pictures: PicturedSchema,
})

export type LookedSide = z.infer<typeof LookedSideSchema>

export type LookedPair = z.infer<typeof LookedPairSchema>

const lookedThatComparedNothingSaysWhy = (looked: {compared: unknown; unread: readonly unknown[]}) =>
  looked.compared !== null || looked.unread.length > 0

const LookedTextSchema = z.discriminatedUnion('left', [
  z.strictObject({
    left: z.literal('out'),
    pixels: z.number().int().nonnegative(),
    differing: z.number().int().nonnegative(),
    reason: z.string().min(1),
  }),
  z.strictObject({left: z.literal('unread'), reason: z.string().min(1)}),
])

export type LookedText = z.infer<typeof LookedTextSchema>

const textLeftOutIsNoMoreThanWhatWasCompared = (compared: {
  region: {readonly w: number; readonly h: number}
  text: LookedText
}) => {
  const {text} = compared
  return (
    text.left === 'unread' || (text.pixels <= compared.region.w * compared.region.h && text.differing <= text.pixels)
  )
}

const LookedArtworkSeenSchema = z.strictObject({
  target: RefSchema,
  design: RefSchema,
  drawn: z.strictObject({
    kind: z.enum(['image', 'svg', 'video']),
    source: z.string(),
    natural: z.strictObject({w: z.number(), h: z.number()}),
  }),
  stated: z.strictObject({
    kind: z.enum(['frame', 'group', 'text', 'vector', 'image', 'instance', 'component']),
    source: z.string().min(1).nullable(),
    fit: z.enum(['cover', 'contain', 'none']).nullable(),
  }),
  box: z.strictObject({page: LookedBoxSchema, design: LookedBoxSchema}),
  interior: LookedBoxSchema,
  agrees: z.discriminatedUnion('read', [
    z.strictObject({
      read: z.literal('contours'),
      onTheContours: z.number().int().nonnegative(),
      differing: z.number().int().nonnegative(),
      weighed: z.number().int().nonnegative(),
      apartFromTheContours: z.number().int().nonnegative(),
      leftOutAsText: z.number().int().nonnegative(),
    }),
    z.strictObject({read: z.literal('unread'), reason: z.string().min(1)}),
  ]),
})

const LookedArtworkSchema = z.discriminatedUnion('left', [
  z.strictObject({
    left: z.literal('out'),
    pixels: z.number().int().nonnegative(),
    differing: z.number().int().nonnegative(),
    reason: z.string().min(1),
    seen: z.array(LookedArtworkSeenSchema),
  }),
  z.strictObject({left: z.literal('unread'), reason: z.string().min(1)}),
])

export type LookedArtwork = z.infer<typeof LookedArtworkSchema>

const artworkLeftOutIsNoMoreThanWhatWasCompared = (compared: {
  region: {readonly w: number; readonly h: number}
  artwork: LookedArtwork
}) => {
  const {artwork} = compared
  return (
    artwork.left === 'unread' ||
    (artwork.pixels <= compared.region.w * compared.region.h && artwork.differing <= artwork.pixels)
  )
}

const artworkCountsNameAPartOfWhatTheyCount = (compared: {artwork: LookedArtwork}) => {
  const {artwork} = compared
  return (
    artwork.left === 'unread' ||
    artwork.seen.every(
      (seen) =>
        seen.agrees.read === 'unread' ||
        (seen.agrees.differing <= seen.agrees.onTheContours && seen.agrees.apartFromTheContours <= seen.agrees.weighed),
    )
  )
}

const LookedSubpixelSchema = z.discriminatedUnion('read', [
  z.strictObject({
    read: z.literal('displaced'),
    accounted: z.number().int().nonnegative(),
    by: z.strictObject({dx: z.number(), dy: z.number()}),
    resampled: z.enum(['page', 'design']),
    reason: z.string().min(1),
  }),
  z.strictObject({read: z.literal('still'), reason: z.string().min(1)}),
  z.strictObject({read: z.literal('unread'), reason: z.string().min(1)}),
])

type LookedSubpixel = z.infer<typeof LookedSubpixelSchema>

const whatHalfAPixelAccountsForIsAPartOfWhatDiffers = (compared: {differing: number; subpixel: LookedSubpixel}) =>
  compared.subpixel.read !== 'displaced' || compared.subpixel.accounted <= compared.differing

const LookedUncomparedSchema = z.strictObject({
  pixels: z.number().int().nonnegative(),
  rows: z.number().int().nonnegative(),
  columns: z.number().int().nonnegative(),
})

const LookedOutsideSchema = z.discriminatedUnion('left', [
  z.strictObject({left: z.literal('nothing')}),
  z.strictObject({
    left: z.literal('out'),
    page: LookedUncomparedSchema,
    design: LookedUncomparedSchema,
    reason: z.string().min(1),
  }),
])

const everyDifferingPixelIsOwnedOrUnattributed = (compared: {differing: number; unattributed: number}) =>
  compared.unattributed <= compared.differing

const LookedComparedSchema = z
  .strictObject({
    region: LookedBoxSchema,
    outside: LookedOutsideSchema,
    scale: z.number().positive(),
    differing: z.number().int().nonnegative(),
    unattributed: z.number().int().nonnegative(),
    text: LookedTextSchema,
    artwork: LookedArtworkSchema,
    subpixel: LookedSubpixelSchema,
  })
  .refine(
    textLeftOutIsNoMoreThanWhatWasCompared,
    'the pixels a comparison left out of itself are pixels it covered, and the differing ones among them are a part of them',
  )
  .refine(
    artworkLeftOutIsNoMoreThanWhatWasCompared,
    'the artwork pixels a comparison left out of itself are pixels it covered, and the differing ones among them are a part of them',
  )
  .refine(
    artworkCountsNameAPartOfWhatTheyCount,
    'what an interior left out of the comparison differs in is a part of what it left out, and what it differs in away from every contour is a part of what it weighed, so neither count of an entry can exceed the pixels it is counted out of',
  )
  .refine(
    whatHalfAPixelAccountsForIsAPartOfWhatDiffers,
    'the differing pixels a displacement of less than one pixel accounts for are a part of the differing pixels the comparison weighed, because that channel states what a part of differing is and never takes anything out of it',
  )
  .refine(
    everyDifferingPixelIsOwnedOrUnattributed,
    'the differing pixels no pair owns are a part of the differing pixels the comparison weighed, so a reader can take one from the other and have the pixels the pairs account for',
  )

export type LookedCompared = z.infer<typeof LookedComparedSchema>

const pairsStandOnAComparison = (looked: {compared: unknown; pairs: readonly unknown[]}) =>
  looked.compared !== null || looked.pairs.length === 0

const sidesStandOnTwoPicturesNobodyCompared = (looked: {compared: unknown; sides: readonly unknown[]}) =>
  looked.compared === null || looked.sides.length === 0

const unweighedCropsStandOnAComparison = (looked: {compared: unknown; unweighed: readonly unknown[]}) =>
  looked.compared !== null || looked.unweighed.length === 0

const differenceNamesTheRegionItWasFoundIn = (looked: {
  compared: unknown
  differences: readonly unknown[]
  unattributed: readonly unknown[]
}) => looked.compared !== null || looked.differences.length + looked.unattributed.length === 0

const pairsSayWhatWasLeftOutOfThem = (looked: {
  compared: {
    readonly text: {readonly left: 'out' | 'unread'}
    readonly artwork: {readonly left: 'out' | 'unread'}
  } | null
  pairs: readonly {readonly excluded: number | null}[]
}) => {
  const {compared} = looked
  if (compared === null) return true
  const unread = compared.text.left === 'unread' || compared.artwork.left === 'unread'
  return looked.pairs.every((pair) => (pair.excluded === null) === unread)
}

const LookedSchema = z
  .strictObject({
    page: z.string().min(1).nullable(),
    design: z.string().min(1).nullable(),
    compared: LookedComparedSchema.nullable(),
    differences: z.array(LookedDifferenceSchema),
    unattributed: z.array(LookedDifferenceSchema),
    pairs: z.array(LookedPairSchema),
    sides: z.array(LookedSideSchema),
    unweighed: z.array(LookedSideSchema),
    unread: z.array(LookedUnreadSchema),
  })
  .refine(
    lookedThatComparedNothingSaysWhy,
    'an answer that states no comparison and reports no difference says why, rather than saying nothing at all',
  )
  .refine(
    pairsStandOnAComparison,
    'a pair the answer reports pixels for stands on a comparison the answer states, rather than on none',
  )
  .refine(
    sidesStandOnTwoPicturesNobodyCompared,
    'a side crop is what a finding carries when the two pictures were not compared, so an answer that states a comparison carries its pairs and its unweighed crops instead',
  )
  .refine(
    unweighedCropsStandOnAComparison,
    'an unweighed crop is one a comparison cut for a pair it did not weigh on its own, so it stands on a comparison the answer states, rather than on none',
  )
  .refine(
    differenceNamesTheRegionItWasFoundIn,
    'a difference names the region it was found in, rather than standing on a comparison the answer does not state',
  )
  .refine(
    pairsSayWhatWasLeftOutOfThem,
    'a pair states how many of its pixels the comparison left out exactly when the comparison knew which of them text covers and which of them artwork covers, and states that it does not know where it could read neither, because a count that leaves one of the two unread is no account of what was left out',
  )

export type Looked = z.infer<typeof LookedSchema>

export const CheckInputSchema = z.object({
  document: PastedSchema.nullish(),
  recall: z.boolean().nullish(),
  region: RegionSchema,
  page: PageRefSchema.nullable(),
  limit: z.number().int().positive().max(MOST_ENTRIES).nullish(),
  pin: z.boolean().nullish(),
})

const AddressSchema = z.discriminatedUnion('names', [
  z.strictObject({names: z.literal('node'), node: RefSchema}),
  z.strictObject({names: z.literal('unit'), node: RefSchema, unit: RefSchema, members: z.array(RefSchema)}),
  z.strictObject({names: z.literal('unread'), node: RefSchema}),
])

const AddressedSchema = z.strictObject({design: RefSchema, address: AddressSchema})

const OutscoredSchema = z.strictObject({
  design: RefSchema,
  page: RefSchema,
  candidate: RefSchema,
  seated: z.number(),
  fits: z.number(),
  why: z.string().min(1),
})

export type Addressed = z.infer<typeof AddressedSchema>

const PlacedAtSchema = z.discriminatedUnion('placed', [
  z.strictObject({
    placed: z.literal('source'),
    target: RefSchema,
    source: SourcePlaceSchema,
    component: PlacedComponentSchema.nullable(),
  }),
  z.strictObject({placed: z.literal('unresolved'), target: RefSchema, component: PlacedComponentSchema.nullable()}),
  z.strictObject({
    placed: z.literal('unread'),
    target: RefSchema,
    component: PlacedComponentSchema.nullable(),
    reason: z.string().min(1),
  }),
  z.strictObject({placed: z.literal('unsought'), target: RefSchema, reason: z.string().min(1)}),
  z.strictObject({placed: z.literal('untargeted'), reason: z.string().min(1)}),
])

export type PlacedAt = z.infer<typeof PlacedAtSchema>

export const PlacedKindSchema = z.enum(PlacedAtSchema.def.options.map((option) => option.shape.placed.value))
export const HonouredSchema = z.enum(['honoured', 'violated', 'advisory'])

export const BecauseSchema = z.enum(['untargeted', 'unpaired', 'unscored'])

const CauseAnswerSchema = z.discriminatedUnion('answered', [
  z.strictObject({
    answered: z.literal('scored'),
    verdict: HonouredSchema,
    observed: z.string().nullable(),
  }),
  z.strictObject({answered: z.literal('absent'), because: BecauseSchema}),
])

const CauseSchema = z.strictObject({
  kind: HintKindSchema,
  states: z.record(z.string(), z.unknown()),
  answer: CauseAnswerSchema,
})

export type Cause = z.infer<typeof CauseSchema>

export const UnexplainedSaysSchema = z.enum(['unstated', 'unscored', 'honoured', 'unnamed', 'moved'])

const aRegionNamesTheHonouredStatementsItContradicts = (region: {
  says: z.infer<typeof UnexplainedSaysSchema>
  contradicts: readonly unknown[]
}) => {
  const names = region.contradicts.length > 0
  if (region.says === 'honoured') return names
  return region.says === 'unscored' || !names
}

const A_CONTRADICTION_IS_A_STATEMENT_A_CHANNEL_CALLED_RIGHT =
  'a region names the statements it contradicts exactly when a channel answered one of them honoured over its pixels and it differs anyway: a region every statement about which was honoured names at least one, a region where some were honoured and the rest reached no verdict names the ones that were and says so in says, and a region nothing accounts for names none, because a region nothing accounts for and a region a channel called right are two different facts and only the second contradicts anything'

const UnexplainedSchema = z
  .strictObject({
    design: RefSchema.nullable(),
    target: RefSchema.nullable(),
    box: LookedBoxSchema,
    pixels: z.number().int().nonnegative(),
    differing: z.number().int().nonnegative(),
    registered: RegisteredSchema,
    expectedByChance: z.number(),
    says: UnexplainedSaysSchema,
    why: z.string().min(1),
    contradicts: z.array(CauseSchema),
    place: PlacedAtSchema,
    pictures: PicturedSchema,
  })
  .refine(aRegionNamesTheHonouredStatementsItContradicts, A_CONTRADICTION_IS_A_STATEMENT_A_CHANNEL_CALLED_RIGHT)

export type Unexplained = z.infer<typeof UnexplainedSchema>

const PixelEvidenceSchema = z.discriminatedUnion('saw', [
  z.strictObject({
    saw: z.literal('differences'),
    differences: z.array(LookedDifferenceSchema).min(1),
    pictures: PicturedSchema,
  }),
  z.strictObject({saw: z.literal('nothing'), pictures: PicturedSchema}),
  z.strictObject({
    saw: z.literal('undistinguished'),
    pixels: z.number().int().positive(),
    differing: z.number().int().positive(),
    reason: z.string().min(1),
    pictures: PicturedSchema,
  }),
  z.strictObject({
    saw: z.literal('unweighed'),
    pixels: z.literal(0),
    reason: z.string().min(1),
    pictures: PicturedSchema,
  }),
  z.strictObject({
    saw: z.literal('excluded'),
    excluded: z.number().int().positive(),
    pixels: z.literal(0),
    reason: z.string().min(1),
    pictures: PicturedSchema,
  }),
  z.strictObject({saw: z.literal('unread'), unread: z.array(LookedUnreadSchema), pictures: PicturedSchema}),
])

export type PixelEvidence = z.infer<typeof PixelEvidenceSchema>

export const SawSchema = z.enum(PixelEvidenceSchema.def.options.map((option) => option.shape.saw.value))

const SaidSchema = z.discriminatedUnion('answered', [
  z.strictObject({
    answered: z.literal('scored'),
    page: RefSchema,
    cover: CoverSchema.extend({scope: z.literal('member')}).optional(),
    address: AddressSchema,
    stands: StandsSchema,
    verdict: HonouredSchema,
    observed: z.string().nullable(),
  }),
  z.strictObject({answered: z.literal('absent'), because: BecauseSchema}),
])

export type Said = z.infer<typeof SaidSchema>

export const AnsweredSchema = z.enum(SaidSchema.def.options.map((option) => option.shape.answered.value))

const readRowsFrom = <From extends string>(from: From) =>
  z.strictObject({
    from: z.literal(from),
    route: z.string().min(1),
    revision: z.string().min(1),
    where: z.string().min(1),
  })

const BehindSchema = z.strictObject({
  ballots: readRowsFrom('ballots'),
  assets: readRowsFrom('assets'),
  findings: readRowsFrom('findings'),
  unexplained: readRowsFrom('unexplained'),
})

export type Behind = z.infer<typeof BehindSchema>

const PairBehindSchema = z.discriminatedUnion('read', [
  z.strictObject({
    read: z.literal('scored'),
    by: z.enum(['stamp', 'cascade', 'vote', 'name', 'declared', 'residue']),
    confidence: z.number(),
    margin: z.number(),
  }),
  z.strictObject({
    read: z.literal('carried'),
    through: RefSchema,
    confidence: z.number(),
    margin: z.number(),
  }),
])

export type PairBehind = z.infer<typeof PairBehindSchema>

export const PairingBehindSchema = z.strictObject({
  page: PairBehindSchema.nullable(),
  source: PairBehindSchema.nullable(),
})

export type PairingBehind = z.infer<typeof PairingBehindSchema>

const BySchema = z.strictObject({dx: z.number().int(), dy: z.number().int()})

const UnreadShiftSchema = z.strictObject({node: RefSchema, reason: z.string().min(1)})

export type UnreadShift = z.infer<typeof UnreadShiftSchema>

export const DisplacedSchema = z.discriminatedUnion('moved', [
  z.strictObject({
    moved: z.literal('by'),
    shifted: RefSchema,
    mover: z.strictObject({design: RefSchema, page: RefSchema}),
    by: BySchema,
    why: z.string().min(1),
  }),
  z.strictObject({
    moved: z.literal('unattributed'),
    shifted: RefSchema,
    by: BySchema,
    unread: z.array(UnreadShiftSchema).readonly(),
    why: z.string().min(1),
  }),
])

const ReadingAtSchema = z.strictObject({
  design: RefSchema,
  stated: RefSchema,
  displaced: DisplacedSchema.nullable(),
  interval: WidthRunSchema,
  widths: z.array(z.number().int().nonnegative()).min(1).readonly(),
  hint: HintSchema,
  says: SaidSchema,
  place: PlacedAtSchema,
  pixels: PixelEvidenceSchema,
  pairing: PairingBehindSchema,
  assets: PicturesKeptSchema,
})

export type ReadingAt = z.infer<typeof ReadingAtSchema>

const WeighsSchema = z.discriminatedUnion('weighed', [
  z.strictObject({
    weighed: z.literal('pixels'),
    pairs: z.number().int().positive(),
    pixels: z.number().int().positive(),
    differing: z.number().int().nonnegative(),
  }),
  z.strictObject({
    weighed: z.literal('excluded'),
    pairs: z.number().int().positive(),
    excluded: z.number().int().positive(),
    reason: z.string().min(1),
  }),
  z.strictObject({weighed: z.literal('none'), reason: z.string().min(1)}),
])

export type Weighs = z.infer<typeof WeighsSchema>

const ReadingGroupSchema = z.strictObject({
  cause: CauseSchema,
  weighs: WeighsSchema,
  seen: z.array(ReadingAtSchema).min(1),
})

export type ReadingGroup = z.infer<typeof ReadingGroupSchema>

const MovedSchema = z.enum(['keys', 'page', 'design', 'content', 'unseen'])

const PairingReadSchema = z.discriminatedUnion('read', [
  z.strictObject({
    read: z.literal('stored'),
    revision: z.string().min(1),
    age: z.number().int().nonnegative(),
  }),
  z.strictObject({
    read: z.literal('repaired'),
    revision: z.string().min(1),
    from: z.string().min(1),
    moved: MovedSchema,
    why: z.string().min(1),
  }),
  z.strictObject({read: z.literal('unaged'), revision: z.string().min(1), reason: z.string().min(1)}),
  z.strictObject({
    read: z.literal('unvouched'),
    revision: z.string().min(1),
    age: z.number().int().nonnegative(),
    why: z.array(z.string().min(1)).min(1),
  }),
  z.strictObject({read: z.literal('unpaired'), reason: z.string().min(1)}),
])

export type PairingRead = z.infer<typeof PairingReadSchema>

const QualitySchema = z.strictObject({
  comparison: z.string().min(1),
  measures: z.string().min(1),
  score: z.number().min(0).max(1),
  distance: z.number().nonnegative(),
  nodes: z.number().int().nonnegative(),
  seated: z.number().int().nonnegative(),
  kept: z.number().int().nonnegative(),
  localisation: z.number().nonnegative(),
  missed: z.number().int().nonnegative(),
  invented: z.number().int().nonnegative(),
  fit: z.number().min(0).max(1).nullable(),
  decided: z.number().min(0).max(1).nullable(),
})

const MeasuresSchema = z.strictObject({
  closeness: z.string().min(1),
  verdict: z.string().min(1),
  departures: z.string().min(1),
  unpaired: z.string().min(1),
})

export type Measures = z.infer<typeof MeasuresSchema>

export const WHAT_THIS_ANSWER_MEASURES: Measures = {
  closeness:
    'pixels.compared.differing, read together with pixels.compared.text.differing and pixels.compared.artwork.differing, is the one figure of this answer that says how far the page is from the design: the weighed pixels of the region the two pictures share that the comparison found to differ, plus the glyph pixels and the artwork contours it leaves out of itself and counts there instead, the three of them counting every differing pixel of that region once between them. It is the figure to rank edits of ONE page by, and it is NOT a figure to rank two builds of one design by while the artwork channel is active: that channel leaves pixels out only where a page states the design node\u2019s own box for the asset it draws there, so how much it leaves out is a fact about how a page marks its artwork rather than about how close it is, and it was measured removing 3580 pixels from one build of a screen and 105 from another build of the same screen. To rank two builds, read differing with the artwork deduction added back, which is differing plus artwork.differing, and read both builds the same way. Two readings of it rank each other only where both cover the same region at the same scale and read the same design through the same design source and document, and where outside says left: out the figure covers the corner the two pictures share alone, so it is a floor that can fall while the page moves further from the design, and the rows and columns named outside that corner are read beside it and never folded into it. Where pixels.compared is null the pass compared nothing and this answer carries no closeness figure at all, which pending states rather than a zero standing in for one. pixels.compared.subpixel is read beside this figure and is neither folded into it nor taken out of it: it states how many of the differing pixels this figure counts \u2014 the weighed ones alone, so none that text.differing or artwork.differing accounts for \u2014 stop differing once one of the two pictures is resampled half a pixel, which is two renderers putting one edge on different device rows rather than a page drawing it elsewhere. It is a part of differing and no deduction from it, it ranks nothing on its own, and it cannot tell that artefact from a page that truly draws a rule half a pixel from where the design states it, which is why nothing is removed for it and why an authored error of half a pixel is caught, if at all, where the geometry is read. It is a distance and names nothing to fix: what to edit is departures, readings and unexplained, and how much of the design the pairing seated is quality.',
  verdict:
    'The verdict is the one word the check stands behind over the whole region, read off the departures it scored and the standings of the pairing, and it is not a distance: two builds of one region whose differing pixels stand orders of magnitude apart commonly answer the same word, and a word puts nothing in an order. Read it for whether the region is done, and pixels.compared.differing for how far from the design the page is.',
  departures:
    'departures counts the statements this check read as violated, one entry per cause, and it is what the check stood behind and never a distance: no statement it weighs compares where a node sits, a growth or a reach that tells the two sides apart nowhere is advisory and no departure, and every reading taken through a doubted pair is held to advisory, so a page far from the design can answer none of them and a page near it many. Measured over six sections built two ways each, it ordered the two builds as pixels.compared.differing did on four, tied on one and ordered them the other way round on one. Read these entries for what to edit, and pixels.compared.differing for how far from the design the page is.',
  unpaired:
    'unpaired counts the design nodes this pairing seated nowhere, which is how much of the design the pairing reached and never how close the page is to it: a node seated on the wrong element leaves this list exactly as a node seated on the right one does, and a node the page draws faithfully under a level the pairing could not match stands in it. Measured over five sections built two ways each, it ordered the two builds as pixels.compared.differing did on two, tied on two and ordered them the other way round on one. Read pixels.compared.differing for how far from the design the page is.',
}

const UnsentFieldSchema = z.enum([
  'departures',
  'outscored',
  'tentative',
  'lost',
  'addressed',
  'readings',
  'readings.seen',
  'unexplained',
  'unexpressible',
  'unpaired',
  'intervals',
  'intervals.hints',
  'intervals.unexpressible',
  'intervals.unevaluable',
  'places',
  'honoured',
  'pixels.differences',
  'pixels.unattributed',
  'pixels.pairs',
  'pixels.sides',
  'pixels.unweighed',
])

export type UnsentField = z.infer<typeof UnsentFieldSchema>

const UnsentSchema = z.strictObject({
  field: UnsentFieldSchema,
  total: z.number().int().positive(),
  held: z.number().int().nonnegative(),
  left: z.number().int().positive(),
  reach: ReachedBySchema,
})

export type Unsent = z.infer<typeof UnsentSchema>

const attribution = {suspect: z.enum(['page', 'design', 'undecided'])}
const [firstHint, ...otherHints] = HintSchema.options

const DepartureSchema = z.discriminatedUnion('kind', [
  firstHint.safeExtend(attribution),
  ...otherHints.map((hint) => hint.safeExtend(attribution)),
])

export type Departure = z.infer<typeof DepartureSchema>

const PairSchema = z.strictObject({design: RefSchema, page: RefSchema})

export const CheckOutputSchema = z
  .object({
    region: RegionSchema,
    verdict: VerdictSchema,
    pairing: PairingReadSchema,
    quality: QualitySchema.nullable(),
    measures: MeasuresSchema,
    behind: BehindSchema.nullable(),
    unsent: z.array(UnsentSchema),
    departures: z.array(DepartureSchema),
    outscored: z.array(OutscoredSchema),
    tentative: z.array(PairSchema),
    lost: z.array(PairSchema),
    addressed: z.array(AddressedSchema),
    readings: z.array(ReadingGroupSchema),
    unexplained: z.array(UnexplainedSchema),
    unexpressible: z.array(UnexpressibleSchema),
    intervals: z.array(IntervalFindingsSchema),
    places: z.array(SourcedTargetSchema),
    honoured: z.array(RefSchema),
    pixels: LookedSchema,
    pictures: PicturesHeldSchema,
    unpaired: z.array(RefSchema),
    ...WidthsSchema.shape,
    pending: z.array(RefSchema),
    unreached: z.array(UnreachedSchema),
    unread: z.array(UnreadSchema),
    served: z.array(ServedFrameSchema).readonly(),
  })
  .refine(nothingPendingWhenNothingIsOutstanding, NOTHING_OUTSTANDING_MEANS_NOTHING_PENDING)
  .refine(theUncomparedPixelPassIsPending, A_PASS_THAT_COMPARED_NOTHING_IS_PENDING)
  .refine(checkHintsNameNoCallOfTheirOwn, A_HINT_NAMES_WHAT_TO_DO_NEXT)

export type CheckOutput = z.infer<typeof CheckOutputSchema>
