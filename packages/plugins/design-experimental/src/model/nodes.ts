import {z} from 'zod'
import {PercentSchema, RatioSchema} from '../hints/amount.js'
import {mintFingerprint} from './fingerprint.js'
import type {Flow} from '../hints/flow.js'
import type {Drawn} from '../hints/typeface.js'
import type {ContainerContext, Declaration} from './declaration.js'
import type {Axis, Box, Corners, Insets, Padding, Size} from './geometry.js'
import type {Color, FomPaint} from './paint.js'
import type {Model} from './ref.js'
import type {WidthRun} from '../page/intervals.js'
import type {PageClaim, PageStamp} from '../page/stamps.js'
import type {Fingerprint, Identified, Tree} from './tree.js'
import type {TextRun} from './typography.js'

export type ComNode = Identified & {
  readonly project: string
  readonly session: string
  readonly page: string
  readonly route: string
  readonly site: string
  readonly fingerprint: Fingerprint
}

export type FomKind = 'frame' | 'group' | 'text' | 'vector' | 'image' | 'instance' | 'component'

export type AutoLayout = {
  readonly axis: Axis
  readonly gap: number | null
  readonly padding: Padding | null
  readonly align: Flow['align']
  readonly justify: Flow['justify']
  readonly wrap: boolean
  readonly grow: boolean
}

export const ReflowStatementSchema = z.object({
  kind: z.enum(['stack', 'wrap', 'scroll']),
  minChildWidth: z.number().positive().optional(),
})

export type ReflowStatement = z.infer<typeof ReflowStatementSchema>

export type FomReflow = {
  readonly kind: ReflowStatement['kind']
  readonly minChildWidth: number | null
}

export const readReflowStatement = (stated: ReflowStatement | undefined): FomReflow | null =>
  stated === undefined ? null : {kind: stated.kind, minChildWidth: stated.minChildWidth ?? null}

export type FomGrowth = 'fixed' | 'hug' | 'fill'

export type FomSizing = {readonly h: FomGrowth | null; readonly v: FomGrowth | null}

export type FomAnchor = 'min' | 'max' | 'center' | 'scale' | 'stretch'

export type FomConstraints = {readonly horizontal: FomAnchor | null; readonly vertical: FomAnchor | null}

export type FomStrokeAlign = 'inside' | 'center' | 'outside'

export type FomStroke = {
  readonly align: FomStrokeAlign
  readonly weight: number
  readonly sides: Insets | null
  readonly paints: readonly FomPaint[]
}

export type FomShadow = {
  readonly layer: 'drop-shadow' | 'inner-shadow'
  readonly x: number
  readonly y: number
  readonly blur: number
  readonly spread: number | null
  readonly color: Color
}

export const UNSTATED = null

export const castPlaces = (shadow: FomShadow): readonly (number | null)[] => [
  shadow.x,
  shadow.y,
  shadow.blur,
  shadow.spread,
]

export type FomBlur = {readonly layer: 'layer-blur' | 'background-blur'; readonly radius: number}

export type FomEffect = FomShadow | FomBlur

export type FomNode = Identified & {
  readonly name: string
  readonly kind: FomKind
  readonly box: Box
  readonly ink: Box | null
  readonly clips: boolean | null
  readonly radius: Corners | null
  readonly text: (TextRun & {readonly runs?: readonly TextRun[]}) | null
  readonly fills: readonly FomPaint[]
  readonly stroke: FomStroke | null
  readonly effects: readonly FomEffect[]
  readonly opacity: number | null
  readonly autoLayout: AutoLayout | null
  readonly reflow: FomReflow | null
  readonly sizing: FomSizing | null
  readonly constraints: FomConstraints | null
  readonly variables: Readonly<Record<string, string>>
  readonly styles?: Readonly<Record<string, string>>
  readonly variants: Readonly<Record<string, string>>
  readonly children: readonly FomNode[]
}

type CarriedButNotStatedAboutTheNode = 'key' | 'fingerprint' | 'box' | 'ink' | 'styles' | 'children'

export type StatedFacts = Required<Omit<FomNode, CarriedButNotStatedAboutTheNode>>

const inStatedOrder = (stated: StatedFacts): StatedFacts => ({
  name: stated.name,
  kind: stated.kind,
  clips: stated.clips,
  radius: stated.radius,
  text: stated.text,
  fills: stated.fills,
  stroke: stated.stroke,
  effects: stated.effects,
  opacity: stated.opacity,
  autoLayout: stated.autoLayout,
  reflow: stated.reflow,
  sizing: stated.sizing,
  constraints: stated.constraints,
  variables: stated.variables,
  variants: stated.variants,
})

export const mintFomIdentity = (stated: StatedFacts): Fingerprint => mintFingerprint(inStatedOrder(stated))

const CLIPPING_IS_A_PROPERTY_OF: readonly FomKind[] = ['frame', 'component', 'instance']

const A_KIND_THAT_HOLDS_NOTHING_IN_CLIPS_NOTHING = false

const A_KIND_THAT_CLIPS_AND_WAS_NOT_STATED = null

export const readClipping = (kind: FomKind, stated: boolean | undefined): boolean | null =>
  stated ??
  (CLIPPING_IS_A_PROPERTY_OF.includes(kind)
    ? A_KIND_THAT_CLIPS_AND_WAS_NOT_STATED
    : A_KIND_THAT_HOLDS_NOTHING_IN_CLIPS_NOTHING)

export type Mark = {
  readonly kind: 'image' | 'svg' | 'video'
  readonly source: string
  readonly natural: Size
  readonly decorative: boolean
}

export type DomNode = Identified & {
  readonly tag: string
  readonly box: Box
  readonly text: string | null
  readonly textBoxes: readonly Box[] | null
  readonly rendered: string | null
  readonly marks: readonly Mark[]
  readonly role: string | null
  readonly label: string | null
  readonly children: readonly DomNode[]
}

type CarriedButNotStatedAboutTheElement = 'key' | 'fingerprint' | 'box' | 'textBoxes' | 'children'

export type StatedElement = Required<Omit<DomNode, CarriedButNotStatedAboutTheElement>>

const inStatedElementOrder = (stated: StatedElement): StatedElement => ({
  tag: stated.tag,
  text: stated.text,
  rendered: stated.rendered,
  marks: stated.marks,
  role: stated.role,
  label: stated.label,
})

export const mintDomIdentity = (stated: StatedElement): Fingerprint => mintFingerprint(inStatedElementOrder(stated))

export type Ancestry = ReadonlyMap<string, DomNode>

export const readDomParents = (tree: Tree<DomNode>): Ancestry => {
  const held = new Map<string, DomNode>()
  for (const node of Object.values(tree.byKey)) for (const child of node.children) held.set(child.key, node)
  return held
}

export type CssomNode = Identified & {
  readonly declarations: readonly Declaration[]
  readonly properties: Readonly<Record<string, string>>
  readonly container: ContainerContext | null
  readonly variables?: Readonly<Record<string, string>>
  readonly face?: Drawn
}

type ResolvedAtOneWidthNotStatedAboutTheCascade = 'key' | 'fingerprint' | 'properties' | 'variables' | 'face'

export type StatedCascade = Required<Omit<CssomNode, ResolvedAtOneWidthNotStatedAboutTheCascade>>

const inStatedCascadeOrder = (stated: StatedCascade): StatedCascade => ({
  declarations: stated.declarations,
  container: stated.container,
})

export const mintCssomIdentity = (stated: StatedCascade): Fingerprint => mintFingerprint(inStatedCascadeOrder(stated))

export const PropShapeSchema = z.strictObject({
  name: z.string().min(1),
  kind: z.enum(['token', 'text', 'enum', 'boolean', 'node']),
  values: z.array(z.string()),
})

export type PropShape = {
  readonly name: string
  readonly kind: z.infer<typeof PropShapeSchema>['kind']
  readonly values: readonly string[]
}

export type Props = readonly PropShape[]

export type Source = {
  readonly specifier: string
  readonly pkg: string | null
  readonly version: string | null
}

export type SrcNode = Identified & {
  readonly site: string
  readonly component: string | null
  readonly element: string
  readonly props: Props
  readonly source: Source | null
  readonly children: readonly SrcNode[]
}

export type AnyNode = ComNode | FomNode | DomNode | CssomNode | SrcNode

const faultsCostDifferently = (asymmetry: {missingCost: number; extraCost: number}) =>
  asymmetry.missingCost !== asymmetry.extraCost

const AsymmetrySchema = z
  .strictObject({missingCost: z.number().positive(), extraCost: z.number().positive()})
  .refine(faultsCostDifferently, 'missing from the build and extra in the build are different faults')

const nestingCostsLessThanWrapping = (wrapper: {openCost: number; extendCost: number}) =>
  wrapper.extendCost < wrapper.openCost

const WrapperCostSchema = z
  .strictObject({openCost: z.number().positive(), extendCost: z.number().positive()})
  .refine(
    nestingCostsLessThanWrapping,
    'an inserted wrapper is one authoring decision and a deeper level is a part of it',
  )

const positionIsTighterThanLength = (tolerances: {alignmentPx: number; lengthPx: number}) =>
  tolerances.alignmentPx <= tolerances.lengthPx

const ChannelOrderSchema = z.tuple([
  z.literal('position'),
  z.literal('length'),
  z.literal('angle'),
  z.literal('area'),
  z.literal('color'),
])

const ColorToleranceSchema = z.strictObject({
  flatAreaDeltaE2000: z.number().positive(),
  provisionalTextAndEdgeDeltaE2000: z.number().positive(),
  boundNotationDeltaE2000: z.number().positive(),
})

const SpacingToleranceSchema = z.strictObject({
  groupingWinsByRatio: RatioSchema,
  outrankedBy: z.literal('containment'),
})

export const TolerancesSchema = z
  .strictObject({
    channelOrder: ChannelOrderSchema,
    alignmentPx: z.number().positive(),
    placementPercentOfSeparation: PercentSchema,
    lengthPx: z.number().positive(),
    angleDegrees: z.number().positive(),
    areaOverlapPercent: PercentSchema,
    color: ColorToleranceSchema,
    spacing: SpacingToleranceSchema,
    pairingNearestRatio: z.number().positive().lt(1),
    asymmetry: AsymmetrySchema,
    wrapper: WrapperCostSchema,
    reportWhenExpectedByChanceBelow: z.number().positive().lte(1),
  })
  .refine(positionIsTighterThanLength, 'position is measured more precisely than length')

export type Tolerances = z.infer<typeof TolerancesSchema>

export type TakenFrom = 'live' | 'mirrored'

export type Measured = {
  readonly width: number
  readonly interval: WidthRun
  readonly taken: TakenFrom
  readonly dom: Tree<DomNode>
  readonly cssom: Tree<CssomNode>
  readonly stamps: readonly PageStamp[]
  readonly claims?: readonly PageClaim[]
}

export type SeenNode = {
  readonly model: Model
  readonly key: string
  readonly parentKey: string | null
  readonly name: string | null
  readonly box: Box | null
  readonly text: string | null
  readonly fingerprint: string | null
  readonly appearance: string | null
  readonly unitKey: string | null
}
