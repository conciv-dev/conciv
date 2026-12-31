import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a design layer carries a name and a page element draws words', () => {
  it('weighs the name only where it is not the words the layer itself says, so one string cannot vote twice', async () => {
    const SAYS = 'How do I get started with Awake Agency?'
    const RENDERS = 'Subscribe to Newsletter'

    const question: FomNode = {
      ...framed({key: 'question', kind: 'text', box: {x: 24, y: 24, w: 320, h: 24}, text: SAYS, children: []}),
      name: SAYS,
    }
    const badge: FomNode = {
      ...framed({key: 'badge', kind: 'frame', box: {x: 420, y: 24, w: 150, h: 24}, text: null, children: []}),
      name: RENDERS,
    }
    const section = framed({
      key: 'section',
      kind: 'frame',
      box: {x: 0, y: 0, w: 600, h: 120},
      text: null,
      children: [question, badge],
    })

    const headline = element({
      key: 'headline',
      tag: 'p',
      box: {x: 24, y: 24, w: 320, h: 24},
      text: RENDERS,
      children: [],
    })
    const chip = element({key: 'chip', tag: 'span', box: {x: 420, y: 24, w: 150, h: 24}, text: null, children: []})
    const bar = element({
      key: 'bar',
      tag: 'div',
      box: {x: 0, y: 0, w: 600, h: 120},
      text: null,
      children: [headline, chip],
    })

    const treed = <N extends {readonly key: string; readonly children: readonly N[]}>(root: N) => ({
      root,
      byKey: Object.fromEntries([root, ...root.children].map((node) => [node.key, node])),
    })
    const {pairing} = await Effect.runPromise(composedPairing())
    const paired = await Effect.runPromise(
      runPairing({
        kind: 'fom-dom',
        left: treed<FomNode>(section),
        right: treed<DomNode>(bar),
        seeds: [],
        previous: null,
        explained: null,
        carried: null,
        pairing,
        deadline: {ms: 30_000},
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        keep: CANDIDATES_KEPT,
        revision: 'r1',
      }),
    )

    const readBallots = (key: string) => {
      const edge = paired.value.edges.find((one) => one.left.key === key)
      const reason = edge?.reason
      return reason !== undefined && (reason.by === 'vote' || reason.by === 'residue') ? reason.ballots : []
    }
    const said = readBallots('question')
    const named = readBallots('badge')

    expect(said.map((ballot) => ballot.candidate.key).toSorted()).toEqual(['bar', 'chip', 'headline'])
    expect(
      said.map((ballot) => 'label' in ballot.score.terms),
      'the layer is named with the very words it says, so the name is read as no evidence at all rather than as a second vote for the words',
    ).toEqual([false, false, false])

    const byName = named.find((ballot) => ballot.candidate.key === 'headline')
    expect(
      byName?.score.terms.label,
      'a layer named something other than its own words is still weighed on that name against the words an element draws',
    ).toBeGreaterThan(0)
    expect(named.find((ballot) => ballot.candidate.key === 'chip')?.score.terms.geometry).toBeGreaterThan(
      byName?.score.terms.geometry ?? 0,
    )
  })
})
