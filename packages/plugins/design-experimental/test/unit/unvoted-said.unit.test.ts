import {describe, expect, it} from 'vitest'
import {fellBackSaid} from '../../src/overlay/overlay-unvoted.js'
import type {Placed, Sizing, Unvoted, Vote} from '../../src/pairing/geometry.js'

describe('the panel says which bar the vote missed', () => {
  const EVERY_UNVOTED: readonly Unvoted[] = [
    'no-framing',
    'no-deltas',
    'too-few-votes',
    'outvoted-by-the-rest',
    'runner-up-too-close',
  ]

  const COUNTED = {voted: 3, against: 3, of: 8, voters: 7}

  const sized = (unvoted: Unvoted | null): Sizing => ({scale: 2, ...COUNTED, took: unvoted === null, unvoted})

  const shifted = (unvoted: Unvoted | null): Vote => ({
    shift: {x: 4, y: 6},
    ...COUNTED,
    took: unvoted === null,
    unvoted,
  })

  const placedWith = (input: {readonly scale: Unvoted | null; readonly offset: Unvoted | null}): Placed => ({
    placing: {scale: 2, x: 4, y: 6},
    sizing: sized(input.scale),
    shift: shifted(input.offset),
  })

  const SIZED_BY_THE_ANCHOR =
    'so a projected box is sized by the one pair that anchors the design, and that touches none of the boxes drawn on a partner'

  const ANCHORED =
    'so a projected box rests on the page element that anchors the design, and that touches none of the boxes drawn on a partner'

  it('names the bar each of the five unvoted readings missed, for the scale vote and for the offset vote, says nothing when both votes cleared, and never gives two readings the same sentence', () => {
    expect(
      fellBackSaid(placedWith({scale: null, offset: null})),
      'a vote that cleared leaves nothing to say',
    ).toBeNull()

    const saidOfScale = EVERY_UNVOTED.map((unvoted) => fellBackSaid(placedWith({scale: unvoted, offset: null})))

    expect(saidOfScale, 'each reading of the scale vote names its own bar and the fallback it forced').toEqual([
      `the composition selected no stage to vote a scale with, so nothing counted the pairs, ${SIZED_BY_THE_ANCHOR}`,
      `no pair offered a scale to count, so there was nothing to vote on, ${SIZED_BY_THE_ANCHOR}`,
      `only 3 of 8 pairs agreed on a scale, fewer than the floor a vote clears whatever the field size, ${SIZED_BY_THE_ANCHOR}`,
      `3 of 7 pairs agreed on a scale, enough to clear the floor and still a minority of the pairs that voted, ${SIZED_BY_THE_ANCHOR}`,
      `3 pairs agreed on a scale and 3 on the next one over, too near a tie to call a winner, ${SIZED_BY_THE_ANCHOR}`,
    ])

    const saidOfOffset = EVERY_UNVOTED.map((unvoted) => fellBackSaid(placedWith({scale: null, offset: unvoted})))

    expect(saidOfOffset, 'each reading of the offset vote names its own bar and the fallback it forced').toEqual([
      `the composition selected no stage to vote an offset with, so nothing counted the pairs, ${ANCHORED}`,
      `no pair offered an offset to count, so there was nothing to vote on, ${ANCHORED}`,
      `only 3 of 8 pairs agreed on an offset, fewer than the floor a vote clears whatever the field size, ${ANCHORED}`,
      `3 of 7 pairs agreed on an offset, enough to clear the floor and still a minority of the pairs that voted, ${ANCHORED}`,
      `3 pairs agreed on an offset and 3 on the next one over, too near a tie to call a winner, ${ANCHORED}`,
    ])

    expect(new Set([...saidOfScale, ...saidOfOffset]).size, 'no two readings of either vote share a sentence').toBe(
      EVERY_UNVOTED.length * 2,
    )

    expect(
      fellBackSaid(placedWith({scale: 'too-few-votes', offset: 'runner-up-too-close'})),
      'when neither vote cleared the panel reads the scale vote, the one that sizes a projected box',
    ).toBe(saidOfScale[2])
  })
})
