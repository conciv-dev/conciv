import type {Placed, Unvoted} from '../pairing/geometry.js'

type Counted = {
  readonly voted: number
  readonly against: number
  readonly of: number
  readonly voters: number
  readonly unvoted: Unvoted | null
}

const A_SCALE = 'a scale'

const AN_OFFSET = 'an offset'

const UNVOTED_SAID: Readonly<Record<Unvoted, (input: {readonly counted: Counted; readonly over: string}) => string>> = {
  'no-framing': ({over}) => `the composition selected no stage to vote ${over} with, so nothing counted the pairs`,
  'no-deltas': ({over}) => `no pair offered ${over} to count, so there was nothing to vote on`,
  'too-few-votes': ({counted, over}) =>
    `only ${String(counted.voted)} of ${String(counted.of)} pairs agreed on ${over}, fewer than the floor a vote clears whatever the field size`,
  'outvoted-by-the-rest': ({counted, over}) =>
    `${String(counted.voted)} of ${String(counted.voters)} pairs agreed on ${over}, enough to clear the floor and still a minority of the pairs that voted`,
  'runner-up-too-close': ({counted, over}) =>
    `${String(counted.voted)} pairs agreed on ${over} and ${String(counted.against)} on the next one over, too near a tie to call a winner`,
}

const unvotedSaid = (input: {readonly counted: Counted; readonly over: string}): string | null => {
  const {unvoted} = input.counted
  return unvoted === null ? null : UNVOTED_SAID[unvoted](input)
}

const SIZED_BY_THE_ANCHOR = 'is sized by the one pair that anchors the design'

const ANCHORED = 'rests on the page element that anchors the design'

const UNTOUCHED = 'and that touches none of the boxes drawn on a partner'

const fellBack = (input: {readonly said: string; readonly instead: string}): string =>
  `${input.said}, so a projected box ${input.instead}, ${UNTOUCHED}`

export const fellBackSaid = (placed: Placed): string | null => {
  const scale = unvotedSaid({counted: placed.sizing, over: A_SCALE})
  if (scale !== null) return fellBack({said: scale, instead: SIZED_BY_THE_ANCHOR})
  const offset = unvotedSaid({counted: placed.shift, over: AN_OFFSET})
  if (offset !== null) return fellBack({said: offset, instead: ANCHORED})
  return null
}
