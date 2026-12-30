import {describe, expect, it} from 'vitest'
import type {PaintedBy} from '../../src/overlay/browser/live-page.js'
import type {EdgeFacts, ObservationFacts} from '../../src/model/row.js'
import {overlayNodes} from '../../src/overlay/overlay-nodes-machine.js'
import {paintedNodes} from '../../src/overlay/overlay-painted-machine.js'
import {type PairedNodeView, readPairedNode} from '../../src/overlay/overlay-rpc.js'

describe('what paints an element, read from the page beside what the pairing attributed', () => {
  const WIDTH = 1440

  const ATTRIBUTED = 'css:1'

  const UNATTRIBUTED = 'css:2'

  const ELEMENT = 'dom:1'

  const DECLARATIONS = 12

  const NOTHING = 0

  const seen = (model: ObservationFacts['model'], key: string): ObservationFacts => ({
    object: `object:${model}:${key}`,
    key,
    model,
    revision: '7',
    observation: 'observation:1',
    width: WIDTH,
    widthFrom: WIDTH,
    widthTo: WIDTH,
    widthFromEdge: 'declared',
    widthToEdge: 'declared',
    parentKey: null,
    name: null,
    boxX: 0,
    boxY: 0,
    boxW: 100,
    boxH: 40,
    boxless: null,
    text: null,
    fingerprint: 'print:1',
    unitKey: null,
    at: 1,
  })

  const paints = (sheets: readonly string[]): PaintedBy => ({
    declarations: DECLARATIONS,
    sheets: [...sheets],
    won: [],
    container: null,
  })

  const painted: EdgeFacts = {
    kind: 'dom-cssom',
    leftObject: `object:${ELEMENT}`,
    rightObject: `object:${ATTRIBUTED}`,
    leftKey: ELEMENT,
    rightKey: ATTRIBUTED,
    state: 'matched',
    relation: 'equivalent',
    confidence: 0.9,
    margin: 0.4,
    reason: 'name',
    reasonDetail: null,
    movedFrom: null,
    movedWhy: null,
    coverId: null,
    coverLevel: null,
    refusedTests: null,
    refusedConfidence: null,
    refusedMargin: null,
    refusedWhy: null,
    seq: 1,
    revision: '7',
    at: 1,
    runs: 1,
    missing: 0,
  }

  it('names the pairing behind an element it attributed and says so where it attributed none', () => {
    const built = overlayNodes({
      observations: [seen('dom', ELEMENT), seen('cssom', ATTRIBUTED)],
      edges: [painted],
      findings: [],
      stated: null,
      positions: null,
      designNode: 'fom:1',
    })
    const attributed = built.nodes.filter((node) => node.layer === 'cssom')

    expect(paintedNodes({painted: null, attributed})).toEqual([])

    const read = paintedNodes({
      painted: new Map([
        [ATTRIBUTED, paints(['site.css'])],
        [UNATTRIBUTED, paints([])],
      ]),
      attributed,
    })

    expect(read.map((node) => [node.key, node.drawnAt, node.pairedTo, node.state])).toEqual([
      [ATTRIBUTED, ATTRIBUTED, ELEMENT, 'matched'],
      [UNATTRIBUTED, UNATTRIBUTED, null, null],
    ])
    expect(read.every((node) => node.findings === NOTHING && node.violated === NOTHING)).toBe(true)
    expect(read[1]?.reason).toMatch(/no dom-cssom row/)

    const [first] = read
    const paired: PairedNodeView | null = first === undefined ? null : readPairedNode(first)

    expect(paired?.pairedTo).toBe(ELEMENT)
    expect(paired?.confidence).toBe(painted.confidence)
  })
})
