import {INSET_SIDES, readInsetsBy, type Box, type Insets, type InsetSide} from '../model/geometry.js'
import type {FomBlur, FomEffect, FomNode, FomShadow, FomStroke, FomStrokeAlign} from '../model/nodes.js'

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

export type PaintedOutside =
  | {readonly paints: 'inside'; readonly reason: string}
  | {readonly paints: 'outside'; readonly outside: Insets; readonly reason: string}

export type Grew =
  | {readonly grew: 'nothing'; readonly reason: string}
  | {readonly grew: 'whole'; readonly outside: Insets; readonly reason: string}
  | {readonly grew: 'short'; readonly outside: Insets; readonly held: Insets; readonly reason: string}

export type Grown = {readonly inPage: Box; readonly inDesign: Box; readonly grew: Grew}

type Sized = {readonly width: number; readonly height: number}

const evenly = (reach: number): Insets => ({top: reach, right: reach, bottom: reach, left: reach})

const shadowReaches = (shadow: FomShadow): Insets => {
  if (shadow.layer === 'inner-shadow') return NO_REACH
  const around = shadow.blur + shadow.spread
  return {
    top: Math.max(NOTHING, around - shadow.y),
    right: Math.max(NOTHING, around + shadow.x),
    bottom: Math.max(NOTHING, around + shadow.y),
    left: Math.max(NOTHING, around - shadow.x),
  }
}

const blurReaches = (blur: FomBlur): Insets =>
  blur.layer === 'background-blur' ? NO_REACH : evenly(Math.max(NOTHING, blur.radius))

const effectReaches = (effect: FomEffect): Insets => ('blur' in effect ? shadowReaches(effect) : blurReaches(effect))

const strokeReaches = (stroke: FomStroke): Insets =>
  readInsetsBy((side) =>
    Math.max(NOTHING, (stroke.sides === null ? stroke.weight : stroke.sides[side]) * OUTSIDE_PART[stroke.align]),
  )

const saidEffect = (effect: FomEffect): string =>
  'blur' in effect
    ? `a ${effect.layer} offset ${String(effect.x)}, ${String(effect.y)} with a blur of ${String(effect.blur)} and a spread of ${String(effect.spread)}`
    : `a ${effect.layer} of radius ${String(effect.radius)}`

const saidStroke = (stroke: FomStroke): string => `a stroke of ${String(stroke.weight)} aligned ${stroke.align}`

const reaches = (reach: Insets): boolean => INSET_SIDES.some((side) => reach[side] > NOTHING)

const furthest = (reached: readonly Insets[]): Insets =>
  readInsetsBy((side) => Math.max(NOTHING, ...reached.map((one) => one[side])))

const sayInsets = (insets: Insets): string =>
  INSET_SIDES.map((side) => `${String(insets[side])} ${SIDE_SAID[side]}`).join(', ')

const sayWhatPaintsOutside = (input: {readonly said: readonly string[]; readonly outside: Insets}): string =>
  `the design states ${input.said.join(' and ')} at this node, which paints ${sayInsets(input.outside)} its box, so each crop was grown to hold that`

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

export const paintedOutside = (node: FomNode): PaintedOutside => {
  const painting = [
    ...node.effects.map((effect) => ({reach: effectReaches(effect), said: saidEffect(effect)})),
    ...(node.stroke === null ? [] : [{reach: strokeReaches(node.stroke), said: saidStroke(node.stroke)}]),
  ].filter((one) => reaches(one.reach))
  if (painting.length === NOTHING) return {paints: 'inside', reason: NOTHING_PAINTS_OUTSIDE}
  const outside = furthest(painting.map((one) => one.reach))
  return {paints: 'outside', outside, reason: sayWhatPaintsOutside({said: painting.map((one) => one.said), outside})}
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
  const cutAway = INSET_SIDES.some((side) => held[side] < outside.outside[side])
  return {
    inPage: grownBy({box: cut.inPage, by: held, scale: scales.page}),
    inDesign: grownBy({box: cut.inDesign, by: held, scale: scales.design}),
    grew: cutAway
      ? {
          grew: 'short',
          outside: outside.outside,
          held,
          reason: sayWhatTheEdgeCutAway({reason: outside.reason, outside: outside.outside, held}),
        }
      : {grew: 'whole', outside: outside.outside, reason: outside.reason},
  }
}
