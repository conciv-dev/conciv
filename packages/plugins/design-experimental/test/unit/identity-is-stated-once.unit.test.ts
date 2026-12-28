import {describe, expect, it} from 'vitest'
import {mintFomIdentity, type StatedFacts} from '../../src/model/nodes.js'

describe('what a node states is hashed once, in one order, with no fact left out', () => {
  const STATED: StatedFacts = {
    name: 'Price',
    kind: 'text',
    clips: false,
    radius: null,
    text: null,
    fills: [],
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: null,
    reflow: null,
    sizing: null,
    constraints: null,
    variables: {},
    variants: {},
  }

  const SPELLED_THE_OTHER_WAY: StatedFacts = {
    variants: {},
    variables: {},
    constraints: null,
    sizing: null,
    reflow: null,
    autoLayout: null,
    opacity: null,
    effects: [],
    stroke: null,
    fills: [],
    text: null,
    radius: null,
    clips: false,
    kind: 'text',
    name: 'Price',
  }

  const OTHERWISE: Readonly<Record<keyof StatedFacts, StatedFacts>> = {
    name: {...STATED, name: 'Cost'},
    kind: {...STATED, kind: 'frame'},
    clips: {...STATED, clips: true},
    radius: {...STATED, radius: {'top-left': 4, 'top-right': 4, 'bottom-right': 4, 'bottom-left': 4}},
    text: {
      ...STATED,
      text: {
        content: 'Per seat',
        typography: {
          family: 'Inter',
          weight: 400,
          size: 14,
          lineHeight: null,
          letterSpacing: null,
          italic: null,
          style: null,
          postScript: null,
          capHeight: null,
          baseline: null,
        },
        case: 'original',
        align: null,
      },
    },
    fills: {...STATED, fills: [{layer: 'solid', color: {r: 1, g: 0, b: 0, a: 1, token: null}}]},
    stroke: {...STATED, stroke: {align: 'inside', weight: 1, sides: null, paints: []}},
    effects: {...STATED, effects: [{layer: 'layer-blur', radius: 2}]},
    opacity: {...STATED, opacity: 0.5},
    autoLayout: {
      ...STATED,
      autoLayout: {
        axis: 'row',
        gap: 8,
        padding: null,
        align: 'center',
        justify: 'start',
        wrap: false,
        grow: false,
      },
    },
    reflow: {...STATED, reflow: {kind: 'wrap', minChildWidth: 240}},
    sizing: {...STATED, sizing: {h: 'fill', v: 'hug'}},
    constraints: {...STATED, constraints: {horizontal: 'min', vertical: 'max'}},
    variables: {...STATED, variables: {'font-size': 'Type/Body'}},
    variants: {...STATED, variants: {size: 'large'}},
  }

  it('prints alike however a design source spells the shape, and differently for every fact the shape declares', () => {
    expect(mintFomIdentity(SPELLED_THE_OTHER_WAY)).toBe(mintFomIdentity(STATED))

    for (const [fact, otherwise] of Object.entries(OTHERWISE))
      expect(mintFomIdentity(otherwise), fact).not.toBe(mintFomIdentity(STATED))
  })
})
