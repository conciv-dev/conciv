import {describe, expect, it} from 'vitest'
import {fellBackSaid} from '../../src/overlay/overlay-unvoted.js'
import type {Unvoted, Vote} from '../../src/pairing/geometry.js'
import type {Placed, Sizing} from '../../src/overlay/overlay-placing.js'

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
    'So a projected box is sized by the one pair that anchors the design, and that touches none of the boxes drawn on a partner.'

  const ANCHORED =
    'So a projected box rests on the page element that anchors the design, and that touches none of the boxes drawn on a partner.'

  it('names the bar each of the five unvoted readings missed as a sentence of its own, follows it with the fallback it forced, restates no count the vote itself reports, says nothing when both votes cleared, and never gives two readings the same sentence', () => {
    expect(fellBackSaid(placedWith({scale: null, offset: null})), 'a vote that cleared leaves nothing to say').toEqual(
      [],
    )

    const saidOfScale = EVERY_UNVOTED.map((unvoted) => fellBackSaid(placedWith({scale: unvoted, offset: null})))

    expect(saidOfScale, 'each reading of the scale vote names its own bar and then the fallback it forced').toEqual([
      ['The composition selected no stage to vote a scale with, so nothing counted the pairs.', SIZED_BY_THE_ANCHOR],
      ['No pair offered a scale to count, so there was nothing to vote on.', SIZED_BY_THE_ANCHOR],
      ['Agreement on a scale fell short of the floor a vote clears whatever the field size.', SIZED_BY_THE_ANCHOR],
      ['Agreement on a scale cleared the floor and is still a minority of the pairs that voted.', SIZED_BY_THE_ANCHOR],
      ['3 pairs agreed on the next scale over, too near a tie to call a winner.', SIZED_BY_THE_ANCHOR],
    ])

    const saidOfOffset = EVERY_UNVOTED.map((unvoted) => fellBackSaid(placedWith({scale: null, offset: unvoted})))

    expect(saidOfOffset, 'each reading of the offset vote names its own bar and then the fallback it forced').toEqual([
      ['The composition selected no stage to vote an offset with, so nothing counted the pairs.', ANCHORED],
      ['No pair offered an offset to count, so there was nothing to vote on.', ANCHORED],
      ['Agreement on an offset fell short of the floor a vote clears whatever the field size.', ANCHORED],
      ['Agreement on an offset cleared the floor and is still a minority of the pairs that voted.', ANCHORED],
      ['3 pairs agreed on the next offset over, too near a tie to call a winner.', ANCHORED],
    ])

    const bars = [...saidOfScale, ...saidOfOffset].flatMap((said) => said.slice(0, 1))

    expect(new Set(bars).size, 'no two readings of either vote share a sentence').toBe(EVERY_UNVOTED.length * 2)

    const voted = String(COUNTED.voted)
    const of = String(COUNTED.of)
    const voters = String(COUNTED.voters)

    expect(
      bars.filter((bar) => bar.includes(`${voted} of ${of}`) || bar.includes(`${voted} of ${voters}`)),
      'no bar restates the ratio the vote sentence above it already reports',
    ).toEqual([])

    expect(
      fellBackSaid(placedWith({scale: 'too-few-votes', offset: 'runner-up-too-close'})),
      'when neither vote cleared the panel reads the scale vote, the one that sizes a projected box',
    ).toEqual(saidOfScale[2])

    for (const said of [...saidOfScale, ...saidOfOffset].flat())
      expect(said.split(' ').length, `"${said}" stays inside the sentence length the panel holds to`).toBeLessThan(31)
  })
})
