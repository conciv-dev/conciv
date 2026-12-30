import {type Box, INSET_SIDES, type Insets, type InsetSide, readInsetsBy} from '../model/geometry.js'
import {
  type FomBlur,
  type FomEffect,
  type FomNode,
  type FomShadow,
  type FomStroke,
  type FomStrokeAlign,
  UNSTATED,
} from '../model/nodes.js'

const NOTHING = 0

const CENTRED_PART = 0.5

const OUTSIDE_PART: Readonly<Record<FomStrokeAlign, number>> = {inside: NOTHING, center: CENTRED_PART, outside: 1}

const NO_REACH: Insets = {top: NOTHING, right: NOTHING, bottom: NOTHING, left: NOTHING}

const SIDE_SAID: Readonly<Record<InsetSide, string>> = {
  top: 'above',
  right: 'to the right of',
  bottom: 'below',
  left: 'to the left of',
}

const NOTHING_PAINTS_OUTSIDE =
  'the design states nothing at this node that paints outside its own box, so each crop was cut at the box itself'

export type PaintsOutside = {
  readonly paints: 'outside'
  readonly outside: Insets
  readonly unstated: readonly string[]
  readonly reason: string
}

export type PaintedOutside = {readonly paints: 'inside'; readonly reason: string} | PaintsOutside

export type Grew =
  | {readonly grew: 'nothing'; readonly reason: string}
  | {readonly grew: 'whole'; readonly outside: Insets; readonly reason: string}
  | {readonly grew: 'short'; readonly outside: Insets; readonly held: Insets; readonly reason: string}
  | {
      readonly grew: 'unstated'
      readonly outside: Insets
      readonly unstated: readonly string[]
      readonly reason: string
    }

export type Grown = {readonly inPage: Box; readonly inDesign: Box; readonly grew: Grew}

type Sized = {readonly width: number; readonly height: number}

const evenly = (reach: number): Insets => ({top: reach, right: reach, bottom: reach, left: reach})

type Reached = {readonly reach: Insets; readonly unstated: string | null}

const REACH_WHOLLY_STATED = null

const reachTheDesignStates = (shadow: FomShadow): number =>
  shadow.spread === UNSTATED ? shadow.blur : shadow.blur + shadow.spread

const sayNoSpreadStated = (shadow: FomShadow): string =>
  `the design states no spread for that ${shadow.layer}, so how far past its blur of ${String(shadow.blur)} it reaches is not among what the design states: a spread it does not state could pull the shadow in or push it further out`

const shadowReaches = (shadow: FomShadow): Reached => {
  if (shadow.layer === 'inner-shadow') return {reach: NO_REACH, unstated: REACH_WHOLLY_STATED}
  const around = reachTheDesignStates(shadow)
  return {
    reach: {
      top: Math.max(NOTHING, around - shadow.y),
      right: Math.max(NOTHING, around + shadow.x),
      bottom: Math.max(NOTHING, around + shadow.y),
      left: Math.max(NOTHING, around - shadow.x),
    },
    unstated: shadow.spread === UNSTATED ? sayNoSpreadStated(shadow) : REACH_WHOLLY_STATED,
  }
}

const blurReaches = (blur: FomBlur): Reached => ({
  reach: blur.layer === 'background-blur' ? NO_REACH : evenly(Math.max(NOTHING, blur.radius)),
  unstated: REACH_WHOLLY_STATED,
})

const effectReaches = (effect: FomEffect): Reached => ('blur' in effect ? shadowReaches(effect) : blurReaches(effect))

const strokeReaches = (stroke: FomStroke): Insets =>
  readInsetsBy((side) =>
    Math.max(NOTHING, (stroke.sides === null ? stroke.weight : stroke.sides[side]) * OUTSIDE_PART[stroke.align]),
  )

const saidSpread = (spread: number | null): string =>
  spread === UNSTATED ? 'no spread at all' : `a spread of ${String(spread)}`

const saidEffect = (effect: FomEffect): string =>
  'blur' in effect
    ? `a ${effect.layer} offset ${String(effect.x)}, ${String(effect.y)} with a blur of ${String(effect.blur)} and ${saidSpread(effect.spread)}`
    : `a ${effect.layer} of radius ${String(effect.radius)}`

const saidStroke = (stroke: FomStroke): string => `a stroke of ${String(stroke.weight)} aligned ${stroke.align}`

const reaches = (reach: Insets): boolean => INSET_SIDES.some((side) => reach[side] > NOTHING)

const furthest = (reached: readonly Insets[]): Insets =>
  readInsetsBy((side) => Math.max(NOTHING, ...reached.map((one) => one[side])))

const sayInsets = (insets: Insets): string =>
  INSET_SIDES.map((side) => `${String(insets[side])} ${SIDE_SAID[side]}`).join(', ')

const sayWhatPaintsOutside = (input: {
  readonly said: readonly string[]
  readonly outside: Insets
  readonly unstated: readonly string[]
}): string => {
  const stated = `the design states ${input.said.join(' and ')} at this node, which paints ${sayInsets(input.outside)} its box, so each crop was grown to hold that`
  return input.unstated.length === NOTHING ? stated : `${stated}, except that ${input.unstated.join(' and ')}`
}

const sayWhatWasNeverStated = (outside: PaintsOutside): string =>
  `${outside.reason}, so each crop holds the reach the design does state and nothing for the part it does not`

const sayWhatTheEdgeCutAway = (input: {
  readonly reason: string
  readonly outside: Insets
  readonly held: Insets
}): string => {
  const short = INSET_SIDES.filter((side) => input.held[side] < input.outside[side]).map(
    (side) => `only ${String(input.held[side])} of the ${String(input.outside[side])} ${SIDE_SAID[side]} it`,
  )
  return `${input.reason}, and the two pictures hold ${short.join(' and ')}, so this crop was cut at the edge of a picture and does not show the whole of what the finding is about`
}

const grewHolding = (input: {readonly outside: PaintsOutside; readonly held: Insets}): Grew => {
  const {outside, held} = input
  if (INSET_SIDES.some((side) => held[side] < outside.outside[side]))
    return {
      grew: 'short',
      outside: outside.outside,
      held,
      reason: sayWhatTheEdgeCutAway({reason: outside.reason, outside: outside.outside, held}),
    }
  if (outside.unstated.length > NOTHING)
    return {
      grew: 'unstated',
      outside: outside.outside,
      unstated: outside.unstated,
      reason: sayWhatWasNeverStated(outside),
    }
  return {grew: 'whole', outside: outside.outside, reason: outside.reason}
}

const roomAround = (input: {readonly box: Box; readonly within: Sized}): Insets => ({
  top: Math.max(NOTHING, input.box.y),
  right: Math.max(NOTHING, input.within.width - (input.box.x + input.box.w)),
  bottom: Math.max(NOTHING, input.within.height - (input.box.y + input.box.h)),
  left: Math.max(NOTHING, input.box.x),
})

const grownBy = (input: {readonly box: Box; readonly by: Insets; readonly scale: number}): Box => {
  const {box, by, scale} = input
  const left = by.left * scale
  const top = by.top * scale
  return {
    x: box.x - left,
    y: box.y - top,
    w: box.w + left + by.right * scale,
    h: box.h + top + by.bottom * scale,
  }
}

const INK_REACHES =
  'the design renders this node past its own box, which is what Figma exports it at, so what its subtree paints outside the box is held too'

const inkReaches = (node: FomNode): Insets | null => {
  const {box, ink} = node
  if (ink === null) return null
  const reach = readInsetsBy((side) => {
    if (side === 'top') return box.y - ink.y
    if (side === 'left') return box.x - ink.x
    if (side === 'bottom') return ink.y + ink.h - (box.y + box.h)
    return ink.x + ink.w - (box.x + box.w)
  })
  return INSET_SIDES.some((side) => reach[side] > NOTHING) ? reach : null
}

export const paintedOutside = (node: FomNode): PaintedOutside => {
  const painting = [
    ...node.effects.map((effect) => ({...effectReaches(effect), said: saidEffect(effect)})),
    ...(node.stroke === null
      ? []
      : [{reach: strokeReaches(node.stroke), unstated: REACH_WHOLLY_STATED, said: saidStroke(node.stroke)}]),
  ].filter((one) => reaches(one.reach) || one.unstated !== REACH_WHOLLY_STATED)
  const ink = inkReaches(node)
  if (ink !== null) painting.push({reach: ink, unstated: REACH_WHOLLY_STATED, said: INK_REACHES})
  if (painting.length === NOTHING) return {paints: 'inside', reason: NOTHING_PAINTS_OUTSIDE}
  const outside = furthest(painting.map((one) => one.reach))
  const unstated = painting.flatMap((one) => (one.unstated === REACH_WHOLLY_STATED ? [] : [one.unstated]))
  return {
    paints: 'outside',
    outside,
    unstated,
    reason: sayWhatPaintsOutside({said: painting.map((one) => one.said), outside, unstated}),
  }
}

export const grownToHold = (input: {
  readonly cut: {readonly inPage: Box; readonly inDesign: Box}
  readonly outside: PaintedOutside
  readonly within: {readonly page: Sized; readonly design: Sized}
  readonly scales: {readonly page: number; readonly design: number}
}): Grown => {
  const {cut, outside, scales, within} = input
  if (outside.paints === 'inside') return {...cut, grew: {grew: 'nothing', reason: outside.reason}}
  const inPage = roomAround({box: cut.inPage, within: within.page})
  const inDesign = roomAround({box: cut.inDesign, within: within.design})
  const held = readInsetsBy((side) =>
    Math.min(outside.outside[side], inPage[side] / scales.page, inDesign[side] / scales.design),
  )
  return {
    inPage: grownBy({box: cut.inPage, by: held, scale: scales.page}),
    inDesign: grownBy({box: cut.inDesign, by: held, scale: scales.design}),
    grew: grewHolding({outside, held}),
  }
}
