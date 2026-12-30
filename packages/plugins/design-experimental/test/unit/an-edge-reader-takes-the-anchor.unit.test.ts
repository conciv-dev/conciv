import {describe, expect, it} from 'vitest'
import type {Ref} from '../../src/model/ref.js'
import {seatOfEachDesignNode} from '../../src/pairing/measured.js'
import {COVER_ANCHOR, COVER_JOINED, type Edge, EdgeSchema} from '../../src/model/edge.js'

describe('a reader of an edge array takes the seat a design node anchors', () => {
  const CARD: Ref = {model: 'fom', key: '408:408'}

  const edge = (right: string, level: number | null): Edge =>
    EdgeSchema.parse({
      kind: 'fom-dom',
      left: CARD,
      right: {model: 'dom', key: right},
      relation: level === COVER_JOINED ? 'part-of' : 'contains',
      reason: {by: 'carried', from: CARD},
      confidence: 1,
      margin: 1,
      moved: null,
      ...(level === null ? {} : {cover: {id: `dom:${right}`, level}}),
    })

  const anchor = edge('card', COVER_ANCHOR)
  const joined = edge('badge', COVER_JOINED)
  const alsoJoined = edge('price', COVER_JOINED)
  const uncovered = edge('card', null)

  it('answers the anchor whichever end of the array it sits at, and the first cover member when the node anchors nothing', () => {
    expect(
      seatOfEachDesignNode([anchor, joined]).get(CARD.key),
      'the cover member arriving last does not displace the seat the node already anchors',
    ).toEqual(anchor.right)
    expect(
      seatOfEachDesignNode([joined, anchor]).get(CARD.key),
      'and the anchor arriving last takes the seat from the cover member read before it',
    ).toEqual(anchor.right)
    expect(
      seatOfEachDesignNode([joined, anchor, alsoJoined]).get(CARD.key),
      'with cover members on both sides of it the anchor still holds the seat',
    ).toEqual(anchor.right)
    expect(
      seatOfEachDesignNode([joined, alsoJoined]).get(CARD.key),
      'a node that anchors nothing answers the cover member read first, not the one read last',
    ).toEqual(joined.right)
    expect(
      seatOfEachDesignNode([alsoJoined, joined]).get(CARD.key),
      'which is the member the array states first, whichever that is',
    ).toEqual(alsoJoined.right)
    expect(
      seatOfEachDesignNode([uncovered, joined]).get(CARD.key),
      'and an edge decided in no cover at all anchors its pair',
    ).toEqual(uncovered.right)
  })
})
