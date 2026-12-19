import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {hintMachine} from '../../src/hint/hint-machine.js'
import type {Declaration} from '../../src/model/declaration.js'
import type {Edge} from '../../src/model/edge.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {readFomSpine, readView} from '../../src/model/view.js'
import type {Region} from '../../src/tools/schemas.js'

describe('the check reads a built region against the design it came from', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const declared = (property: string, value: string): Declaration => ({
    property,
    value,
    authored: value,
    specificity: [0, 1, 0],
    order: 0,
  })

  const card: FomNode = {
    hash: 'card',
    name: 'Card',
    kind: 'frame',
    box: {x: 0, y: 0, w: 600, h: 200},
    text: null,
    fills: [],
    autoLayout: {
      axis: 'row',
      gap: 16,
      padding: {top: 24, right: 24, bottom: 24, left: 24},
      align: 'center',
      justify: 'start',
      wrap: false,
      grow: false,
    },
    sizing: null,
    constraints: null,
    variables: {},
    variants: {},
    children: [],
  }

  const design: Tree<FomNode> = {root: card, byKey: {'0:1': card}}

  const element: DomNode = {
    hash: '0',
    tag: 'div',
    box: {x: 0, y: 0, w: 600, h: 200},
    text: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  }

  const styled = (declarations: readonly Declaration[], properties: Readonly<Record<string, string>>): CssomNode => ({
    hash: '0',
    declarations,
    properties,
    container: null,
  })

  const measure = (style: CssomNode): Measured => ({
    width: 1280,
    dom: {root: element, byKey: {'0': element}},
    cssom: {root: style, byKey: {'0': style}},
  })

  const pair: Edge = {
    kind: 'fom-dom',
    left: {model: 'fom', key: '0:1'},
    right: {model: 'dom', key: '0'},
    cardinality: 'one',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    pinned: false,
    moved: null,
  }

  const check = (style: CssomNode) => {
    const observed = [measure(style)]
    const projection = readView({spine: readFomSpine(design), edges: [pair]})
    const read = hintMachine({hash: 'one', projection, region: REGION, design, observed}, null)
    return deltaMachine({hash: 'one', hints: read.hints, observed, pairs: [pair], region: REGION}, null).deltas
  }

  it('calls a column that the design states as a row violated, with the wider gap it measured, and calls the agreeing layout honoured', () => {
    const broken = check(
      styled([declared('display', 'flex'), declared('flex-direction', 'column'), declared('column-gap', '40px')], {
        display: 'flex',
        'flex-direction': 'column',
        'column-gap': '40px',
        'padding-top': '24px',
      }),
    )
    expect(broken.filter((delta) => delta.honoured === 'violated')).toMatchObject([
      {hint: {kind: 'flow', axis: 'row'}, observed: 'column'},
      {hint: {kind: 'escape', property: 'column-gap', px: 16}, observed: '40px'},
    ])

    const kept = check(
      styled([declared('display', 'flex'), declared('flex-direction', 'row'), declared('gap', 'var(--space-4)')], {
        display: 'flex',
        'flex-direction': 'row',
        'column-gap': '16px',
      }),
    )
    expect(kept.filter((delta) => delta.honoured === 'violated')).toEqual([])
    expect(kept.filter((delta) => delta.honoured === 'honoured')).toMatchObject([
      {hint: {kind: 'flow', axis: 'row'}, observed: 'row'},
      {hint: {kind: 'escape', property: 'column-gap'}, observed: '16px'},
    ])
  })
})
