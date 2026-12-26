import type {Unvoted} from '../pairing/geometry.js'
import type {Placed} from './overlay-placing.js'

type Counted = {
  readonly against: number
  readonly unvoted: Unvoted | null
}

type Over = {
  readonly one: string
  readonly bare: string
}

const A_SCALE: Over = {one: 'a scale', bare: 'scale'}

const AN_OFFSET: Over = {one: 'an offset', bare: 'offset'}

const UNVOTED_SAID: Readonly<Record<Unvoted, (input: {readonly counted: Counted; readonly over: Over}) => string>> = {
  'no-framing': ({over}) => `The composition selected no stage to vote ${over.one} with, so nothing counted the pairs.`,
  'no-deltas': ({over}) => `No pair offered ${over.one} to count, so there was nothing to vote on.`,
  'too-few-votes': ({over}) =>
    `Agreement on ${over.one} fell short of the floor a vote clears whatever the field size.`,
  'outvoted-by-the-rest': ({over}) =>
    `Agreement on ${over.one} cleared the floor and is still a minority of the pairs that voted.`,
  'runner-up-too-close': ({counted, over}) =>
    `${String(counted.against)} pairs agreed on the next ${over.bare} over, too near a tie to call a winner.`,
}

const unvotedSaid = (input: {readonly counted: Counted; readonly over: Over}): string | null => {
  const {unvoted} = input.counted
  return unvoted === null ? null : UNVOTED_SAID[unvoted](input)
}

const SIZED_BY_THE_ANCHOR =
  'So a projected box is sized by the one pair that anchors the design, and that touches none of the boxes drawn on a partner.'

const ANCHORED =
  'So a projected box rests on the page element that anchors the design, and that touches none of the boxes drawn on a partner.'

export const fellBackSaid = (placed: Placed): readonly string[] => {
  const scale = unvotedSaid({counted: placed.sizing, over: A_SCALE})
  if (scale !== null) return [scale, SIZED_BY_THE_ANCHOR]
  const offset = unvotedSaid({counted: placed.shift, over: AN_OFFSET})
  if (offset !== null) return [offset, ANCHORED]
  return []
}
