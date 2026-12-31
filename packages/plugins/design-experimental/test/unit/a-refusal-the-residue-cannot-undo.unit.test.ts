import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {testMatchers} from '../utils/matchers.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'
import type {DomNode} from '../../src/model/nodes.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a seat another candidate agrees with the stated box far better than the seated element does', () => {
  const marked = (node: DomNode): DomNode => ({
    ...node,
    marks: [{kind: 'image', source: 'a.png', natural: {w: 100, h: 100}, decorative: false}],
  })

  const artBox = {x: 0, y: 0, w: 100, h: 100}
  const noteBox = {x: 0, y: 120, w: 100, h: 20}
  const sectionBox = {x: 0, y: 0, w: 200, h: 200}

  it('stays refused once the pairing has refused it, rather than being seated again on the same element by the residue', async () => {
    const art = framed({key: 'art', kind: 'image', box: artBox, text: null, children: []})
    const note = framed({key: 'note', kind: 'text', box: noteBox, text: 'Hello', children: []})
    const section = framed({key: 'section', kind: 'frame', box: sectionBox, text: null, children: [art, note]})
    const pic = marked(
      element({key: '/body/pic', tag: 'img', box: {x: 0, y: 0, w: 24, h: 24}, text: null, children: []}),
    )
    const box = element({key: '/body/box', tag: 'div', box: artBox, text: null, children: []})
    const said = element({key: '/body/said', tag: 'p', box: noteBox, text: 'Hello', children: []})
    const body = element({key: '/body', tag: 'body', box: sectionBox, text: null, children: [pic, box, said]})

    const paired = await Effect.runPromise(
      Effect.gen(function* settle() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: {root: section, byKey: {section, art, note}},
          right: {root: body, byKey: {'/body': body, '/body/pic': pic, '/body/box': box, '/body/said': said}},
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing: {...composed.pairing, matchers: testMatchers()},
          deadline: {ms: 30_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: 'r1',
        })
      }),
    )
    const stood = paired.value.standings.find((entry) => entry.at.left.key === 'art')

    expect(
      paired.value.edges.filter((edge) => edge.left.key === 'art'),
      'the image node won its element on the mark and the family alone, where a sibling element agrees with the box it states nearly four times better, so the pairing refuses that seat and no later stage hands the element back to it',
    ).toEqual([])
    expect(
      stood?.standing.state,
      'the design node stands as an orphan, which is how the pairing says it holds no element at all',
    ).toBe('orphan')
    expect(
      stood?.standing.state === 'orphan' ? stood.standing.why : null,
      'and it carries the reason it was refused for, so a reader is told which candidate contested the seat rather than reading a seat the pairing had already doubted',
    ).toBe('contested')
    expect(
      paired.value.edges.map((edge) => `${edge.left.key}|${edge.right.key}`).toSorted(),
      'the pairs the refusal does not touch are untouched: the text node keeps the element it won on its words and the section keeps the element it was voted onto',
    ).toEqual(['note|/body/said', 'section|/body'])
  })
})
