import {describe, expect, it} from 'vitest'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode} from '../../src/model/nodes.js'
import {NO_DIALECT} from '../../src/pairing/tolerances.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a region the check could not set up', () => {
  const frame: FomNode = {
    key: 'panel',
    fingerprint: null,
    name: 'Panel',
    kind: 'frame',
    box: {x: 0, y: 0, w: 600, h: 72},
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
    ink: null,
    variants: {},
    clips: null,
    radius: null,
    children: [],
  }

  const design = {root: frame, byKey: {panel: frame}}

  const node: DomNode = {
    key: '0',
    fingerprint: null,
    tag: 'div',
    box: {x: 0, y: 0, w: 600, h: 72},
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  }

  const page = {root: node, byKey: {'0': node}}

  const style: CssomNode = {key: '0', fingerprint: null, declarations: [], properties: {}, container: null}

  const cssom = {root: style, byKey: {'0': style}}

  const pairedTo = (fom: string, dom: string): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: fom},
    right: {model: 'dom', key: dom},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    pinned: false,
    moved: null,
  })

  const standing = (edge: Edge): StandingEntry => ({
    at: edgeStanding(edge),
    standing: {state: 'matched', edge, runs: 2},
  })

  const read = (input: {readonly region: Region; readonly edges: readonly Edge[]}) =>
    readHints({
      design,
      page,
      cssom,
      mapping: reviveMapping({
        edges: input.edges,
        standings: input.edges.map(standing),
        revision: 'r1',
        fingerprints: null,
      }),
      dialect: NO_DIALECT,
      resolver: ladderResolver,
      unit: null,
      region: input.region,
    })

  it('says the key names no node of the design that was read, rather than reporting nothing about a region nobody looked at', () => {
    const hints = read({region: {model: 'fom', key: 'nowhere'}, edges: [pairedTo('panel', '0')]})

    expect(hints).toMatchObject([
      {
        kind: 'setup',
        need: 'key',
        run: expect.stringContaining('ask again for a region the design that was read holds'),
      },
    ])
  })

  it('says the page pairs to nothing under a region the design does hold, rather than reporting it as honoured', () => {
    const hints = read({region: {model: 'fom', key: 'panel'}, edges: []})

    expect(hints).toMatchObject([
      {kind: 'setup', need: 'page', run: expect.stringContaining('no call changes this one')},
    ])
  })

  it('says nothing about setup once the region holds a node the page pairs to', () => {
    const hints = read({region: {model: 'fom', key: 'panel'}, edges: [pairedTo('panel', '0')]})

    expect(hints.filter((hint) => hint.kind === 'setup')).toEqual([])
  })
})
