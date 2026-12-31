import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'
import {anchorsItsPair} from '../../src/model/edge.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a progress bar the page draws one element deeper than the design states', () => {
  const CELL = {x: 0, y: 0, w: 155, h: 64}

  const BAR = {x: 0, y: 0, w: 100, h: 6}

  const readDesign = (filled: number): Tree<FomNode> => {
    const fill = framed({key: 'fill', kind: 'vector', box: {...BAR, w: filled}, text: null, children: []})
    const track = framed({key: 'track', kind: 'frame', box: BAR, text: null, children: [fill]})
    const wrapper = framed({key: 'wrapper', kind: 'frame', box: BAR, text: null, children: [track]})
    const cell = framed({key: 'cell', kind: 'frame', box: CELL, text: null, children: [wrapper]})
    return {root: cell, byKey: {cell, wrapper, track, fill}}
  }

  const readPage = (filled: number): Tree<DomNode> => {
    const inner = element({key: 'page-inner', tag: 'span', box: {...BAR, w: filled}, text: null, children: []})
    const fill = element({key: 'page-fill', tag: 'div', box: {...BAR, w: filled}, text: null, children: [inner]})
    const track = element({key: 'page-track', tag: 'div', box: BAR, text: null, children: [fill]})
    const wrapper = element({key: 'page-wrapper', tag: 'div', box: BAR, text: null, children: [track]})
    const cell = element({key: 'page-cell', tag: 'td', box: CELL, text: null, children: [wrapper]})
    return {
      root: cell,
      byKey: {'page-cell': cell, 'page-wrapper': wrapper, 'page-track': track, 'page-fill': fill, 'page-inner': inner},
    }
  }

  const seatsAt = (filled: number) =>
    Effect.runPromise(
      Effect.gen(function* pair() {
        const composed = yield* composedPairing()
        const paired = yield* runPairing({
          kind: 'fom-dom',
          left: readDesign(filled),
          right: readPage(filled),
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing: composed.pairing,
          deadline: {ms: 30_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: `filled-${String(filled)}`,
        })
        return paired.value.edges
          .filter((edge) => edge.kind === 'fom-dom' && anchorsItsPair(edge))
          .map((edge) => [edge.left.key, edge.right.key])
          .toSorted((one, other) => (one[0] ?? '').localeCompare(other[0] ?? ''))
      }),
    )

  it('seats the wrapper and the track on the wrapper and the track the page draws for them, whether the fill nearly covers the track or barely starts it, because a node is read against the element its own parent settled on rather than the element a blind solve guessed for it', async () => {
    const nearlyFull = await seatsAt(92)

    expect(
      nearlyFull,
      'the track the design states takes the element that draws a track rather than the element that draws the fill inside it, and the fill the design states takes the innermost of the two elements drawn at its own box',
    ).toEqual([
      ['cell', 'page-cell'],
      ['fill', 'page-inner'],
      ['track', 'page-track'],
      ['wrapper', 'page-wrapper'],
    ])

    const barelyStarted = await seatsAt(25)

    expect(
      barelyStarted,
      'and the same chain seats the same way when the fill is a quarter of the track, so the seat does not turn on how full the bar is',
    ).toEqual(nearlyFull)
  })
})
