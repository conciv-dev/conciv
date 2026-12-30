import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {hasArea} from '../pairing/placement.js'
import type {FomKind, FomNode} from '../model/nodes.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import type {Axis, Box, InsetSide} from '../model/geometry.js'
import {authoredAs, type Token, TokenSchema} from './amount.js'

const AXES = ['width', 'height'] as const

export type SizeAxis = (typeof AXES)[number]

const AxisSchema = z.enum(AXES)

const PadsSchema = z.discriminatedUnion('names', [
  z.strictObject({names: z.literal('stated'), amount: TokenSchema}),
  z.strictObject({names: z.literal('holds-more-than-it-fixes')}),
  z.strictObject({names: z.literal('unread')}),
])

type Pads = z.infer<typeof PadsSchema>

export const ReachSchema = z.strictObject({
  kind: z.literal('reach'),
  target: RefSchema,
  design: RefSchema,
  axis: AxisSchema,
  pads: PadsSchema,
  discriminates: z.boolean(),
  why: z.string().trim().min(1),
})

export type Reach = z.infer<typeof ReachSchema>

export const SquareSchema = z.strictObject({
  kind: z.literal('square'),
  target: RefSchema,
  design: RefSchema,
  step: TokenSchema,
  why: z.string().trim().min(1),
})

export type Square = z.infer<typeof SquareSchema>

const {lengthPx} = MEASURED_TOLERANCES

const ENDS = 2

const NOTHING = 0

const DIM: Readonly<Record<SizeAxis, 'w' | 'h'>> = {width: 'w', height: 'h'}

export type FixedAxis = {readonly axis: SizeAxis; readonly growth: 'h' | 'v'; readonly dim: 'w' | 'h'}

export const FIXED_AXES: readonly FixedAxis[] = [
  {axis: 'width', growth: 'h', dim: 'w'},
  {axis: 'height', growth: 'v', dim: 'h'},
]

const STATES_A_SIZE: readonly FomKind[] = ['frame', 'instance', 'component']

export const fixesTheAxis = (input: {
  readonly node: FomNode
  readonly parent: FomNode | null
  readonly axis: FixedAxis
}): boolean => {
  const {node, parent, axis} = input
  if (!STATES_A_SIZE.includes(node.kind) || node.sizing?.[axis.growth] !== 'fixed') return false
  return parent === null || node.box[axis.dim] <= parent.box[axis.dim] + lengthPx
}

const ALONG_THE_AXIS: Readonly<Record<Axis, SizeAxis>> = {row: 'width', column: 'height'}

const ENDS_OF_THE_AXIS: Readonly<Record<SizeAxis, readonly InsetSide[]>> = {
  width: ['left', 'right'],
  height: ['top', 'bottom'],
}

const A_PARENT_THAT_LAYS_NOTHING_OUT_PADS_NOTHING = 0

const A_SOLE_CHILD_IS_LEFT_EVERYTHING_THE_AXIS_HOLDS = 1

export const fillsTheSameLength = (input: {
  readonly node: FomNode
  readonly parent: FomNode | null
  readonly axis: FixedAxis
}): boolean => {
  const {node, parent, axis} = input
  if (parent === null) return false
  const layout = parent.autoLayout
  if (
    layout !== null &&
    ALONG_THE_AXIS[layout.axis] === axis.axis &&
    parent.children.length > A_SOLE_CHILD_IS_LEFT_EVERYTHING_THE_AXIS_HOLDS
  )
    return false
  const padding = layout?.padding ?? null
  const pads = ENDS_OF_THE_AXIS[axis.axis].reduce(
    (sum, side) => sum + (padding?.[side] ?? A_PARENT_THAT_LAYS_NOTHING_OUT_PADS_NOTHING),
    A_PARENT_THAT_LAYS_NOTHING_OUT_PADS_NOTHING,
  )
  return Math.abs(node.box[axis.dim] - (parent.box[axis.dim] - pads)) <= lengthPx
}

const PADS_THE_AXIS: Readonly<Record<SizeAxis, readonly string[]>> = {
  width: ['padding-inline', 'padding-left'],
  height: ['padding-block', 'padding-top'],
}

export const readPaddingProperties = (axis: SizeAxis): readonly string[] => PADS_THE_AXIS[axis]

type Holding = {readonly box: Box; readonly children: readonly Holding[]}

const holdsText = (node: FomNode): boolean => node.text !== null || node.children.some((child) => holdsText(child))

const readHeldExtent = (input: {readonly node: Holding; readonly axis: SizeAxis}): number | null => {
  const boxes = input.node.children.filter(hasArea).map((child) => child.box)
  if (boxes.length === NOTHING) return null
  const starts = input.axis === 'width' ? boxes.map((box) => box.x) : boxes.map((box) => box.y)
  const ends = input.axis === 'width' ? boxes.map((box) => box.x + box.w) : boxes.map((box) => box.y + box.h)
  return Math.max(...ends) - Math.min(...starts)
}

export type Padding = {readonly px: number} | Pads

export const statesTheAmount = (padding: Padding): padding is {readonly px: number} => 'px' in padding

export const readPaddingThatReaches = (input: {readonly node: Holding; readonly axis: SizeAxis}): Padding => {
  const held = readHeldExtent(input)
  if (held === null) return {names: 'unread'}
  const needed = (input.node.box[DIM[input.axis]] - held) / ENDS
  return needed <= NOTHING ? {names: 'holds-more-than-it-fixes'} : {px: needed}
}

const HOLDS_MORE_THAN_IT_FIXES: Pads['names'] = 'holds-more-than-it-fixes'

export const reachesTheSameWay = (input: {
  readonly node: Holding
  readonly dom: Holding
  readonly axis: SizeAxis
}): boolean => {
  const design = readPaddingThatReaches({node: input.node, axis: input.axis})
  const page = readPaddingThatReaches({node: input.dom, axis: input.axis})
  if (statesTheAmount(design)) return statesTheAmount(page) && Math.abs(design.px - page.px) <= lengthPx
  if (statesTheAmount(page)) return false
  return design.names === HOLDS_MORE_THAN_IT_FIXES && page.names === HOLDS_MORE_THAN_IT_FIXES
}

const DOES_NOT_FILL = 'that what it holds does not fill'

export const sayReach = (input: {
  readonly axis: SizeAxis
  readonly pads: Pads
  readonly discriminates: boolean
}): string => {
  const fixes = `the design fixes a ${input.axis} at the node itself`
  if (input.pads.names === 'unread')
    return `${fixes} and the design source that answered the design carried nothing inside it with an area, so what it holds along that axis is not read here and neither is the padding that would come to that ${input.axis}`
  const arrive =
    input.pads.names === 'holds-more-than-it-fixes'
      ? `${fixes} that what it holds already fills or overruns, so no padding comes to it and there is no padding step to answer in: the length to change is the length of what it holds, at the child that differs, and never a length written at this node`
      : `${fixes} ${DOES_NOT_FILL}, and the padding at each end that comes to it is what this project calls ${authoredAs(input.pads.amount)}, so the length follows from what it holds and that padding instead of being pinned at the node`
  if (input.discriminates) return arrive
  return `${arrive}; the padding at each end the page leaves around what it holds is the padding the design's own length comes to, so both sides arrive at that ${input.axis} from what they hold and the same padding and this reading tells them apart nowhere: it is reported and is no departure, and nothing here asks a page to write that length at the node, because what differs between the two is the length of what each holds and the reading at that child is where it is answered`
}

export const sayNoNameForIt = (input: {readonly axis: SizeAxis; readonly said: string}): string =>
  `the design fixes a ${input.axis} ${DOES_NOT_FILL}, and this project states no name for the padding at each end that would come to it: ${input.said}, so a reader cannot state that padding in the project's own vocabulary and nothing but the length itself is left to hand over`

export const statesASquare = (node: FomNode): boolean =>
  !holdsText(node) && Math.abs(node.box.w - node.box.h) <= lengthPx

export const sayASquare = (step: Token): string =>
  `the design draws a square that holds no text, so it has nothing of its own to size it and one name the project states for both of its axes sizes it: ${authoredAs(step)}`

export const sayOneAxisOnly = (input: {readonly across: string; readonly along: string}): string =>
  `the design draws a square that holds no text, and this project states ${input.across} across it and ${input.along} along it, so it names the two axes of that square separately and a reader given one of them would size a single axis`
