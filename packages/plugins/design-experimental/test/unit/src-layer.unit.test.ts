import {describe, expect, it} from 'vitest'
import type {EdgeFacts, ObservationFacts} from '../../src/model/row.js'
import {overlayDrawn} from '../../src/overlay/overlay-draw-machine.js'
import {overlayNodes} from '../../src/overlay/overlay-nodes-machine.js'
import {OverlayNodeSchema, readSourceNode, type OverlayLayer} from '../../src/overlay/overlay-rpc.js'

describe('the source layer draws on the element the page built from it', () => {
  const WIDTH = 1440

  const SITE = 'src/components/button.tsx:12:4'

  const UNBUILT = 'src/components/dialog.tsx:40:2'

  const FIRST_ELEMENT = {x: 10, y: 20, w: 120, h: 32}

  const SECOND_ELEMENT = {x: 10, y: 60, w: 120, h: 32}

  const NAMES_NO_ELEMENT = 'this node names no page element to carry its box'

  const NO_COM_SRC =
    'no com-src edge of this revision names this source node, so the page built no instance of it and nothing carries its box'

  const SOURCE_ALONE: Readonly<Record<OverlayLayer, boolean>> = {
    fom: false,
    dom: false,
    cssom: false,
    com: false,
    src: true,
  }

  const seen = (input: {
    readonly model: ObservationFacts['model']
    readonly key: string
    readonly name: string | null
  }): ObservationFacts => ({
    object: `object:${input.model}:${input.key}`,
    key: input.key,
    model: input.model,
    revision: '7',
    observation: 'observation:1',
    width: WIDTH,
    widthFrom: WIDTH,
    widthTo: WIDTH,
    widthFromEdge: 'declared',
    widthToEdge: 'declared',
    parentKey: null,
    name: input.name,
    boxX: null,
    boxY: null,
    boxW: null,
    boxH: null,
    boxless: input.model === 'src' ? 'no-single-box' : 'dom-of-the-same-key',
    text: null,
    fingerprint: null,
    unitKey: null,
    at: 1,
  })

  const joined = (input: {
    readonly kind: EdgeFacts['kind']
    readonly leftKey: string
    readonly rightKey: string
  }): EdgeFacts => ({
    kind: input.kind,
    leftObject: `object:${input.leftKey}`,
    rightObject: `object:${input.rightKey}`,
    leftKey: input.leftKey,
    rightKey: input.rightKey,
    state: 'matched',
    runs: 1,
    missing: 0,
    relation: input.kind === 'com-dom' ? 'equivalent' : 'related',
    confidence: 1,
    margin: 1,
    reason: 'stamp',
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
  })

  it('carries a source node the rpc accepts, draws it on the live element of the first instance built from its site, states how many elements that one site built, and counts the site the page built nothing from as unplaced with the reason it names no element', () => {
    const observations = [
      seen({model: 'src', key: SITE, name: null}),
      seen({model: 'src', key: UNBUILT, name: null}),
      seen({model: 'com', key: 'com:one', name: 'Button'}),
      seen({model: 'com', key: 'com:two', name: 'Button'}),
    ]
    const edges = [
      joined({kind: 'com-src', leftKey: 'com:one', rightKey: SITE}),
      joined({kind: 'com-src', leftKey: 'com:two', rightKey: SITE}),
      joined({kind: 'com-dom', leftKey: 'com:one', rightKey: 'dom:one'}),
      joined({kind: 'com-dom', leftKey: 'com:two', rightKey: 'dom:two'}),
      joined({kind: 'fom-src', leftKey: 'fom:Button', rightKey: SITE}),
    ]
    const rects = new Map([
      ['dom:one', FIRST_ELEMENT],
      ['dom:two', SECOND_ELEMENT],
    ])

    const {nodes} = overlayNodes({
      observations,
      edges,
      findings: [],
      stated: null,
      positions: null,
      designNode: 'fom:Button',
    })
    const sourced = nodes.flatMap((node) => {
      const read = readSourceNode(node)
      return read === null ? [] : [read]
    })
    const built = sourced.find((node) => node.key === SITE)
    const unbuilt = sourced.find((node) => node.key === UNBUILT)

    expect(
      sourced.map((node) => OverlayNodeSchema.safeParse(node).success),
      'the rpc accepts every source row the machine builds',
    ).toEqual([true, true])
    expect(
      [built?.element, built?.instanceKey, built?.instances, built?.namedBy, built?.drawnAt],
      'a source node reaches the page through the instance built from it and the element that instance rendered',
    ).toEqual(['Button', 'com:one', 2, 'fom:Button', 'dom:one'])
    expect(
      [unbuilt?.instances, unbuilt?.instanceKey, unbuilt?.drawnAt, unbuilt?.reason],
      'a site the page built nothing from names no instance, no element and says so',
    ).toEqual([0, null, null, NO_COM_SRC])

    const drawn = overlayDrawn({nodes, layers: SOURCE_ALONE, rects, placed: null})

    expect(
      drawn.drawn.map((one) => [one.id, one.box]),
      'the one source node the page built is drawn on that element, at the rect the live page reports, and never at a box of its own',
    ).toEqual([[`src:${SITE}`, FIRST_ELEMENT]])
    expect(
      drawn.missing,
      'the site the page built nothing from is counted as unplaced rather than dropped, through the vocabulary the other layers are counted in',
    ).toEqual([{layer: 'src', why: NAMES_NO_ELEMENT, nodes: 1}])
  })
})
