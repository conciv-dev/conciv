import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {ControlSchema} from '../../src/hints/control.js'
import {readHints} from '../../src/hints/hint-reader.js'
import {HINT_KINDS, HintSchema} from '../../src/hints/hint.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomKind, FomNode, Measured} from '../../src/model/nodes.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {NO_DIALECT} from '../../src/pairing/tolerances.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('the control hint', () => {
  const REGION: Region = {model: 'fom', key: 'nav'}

  const NO_STAMPS: readonly PageStamp[] = []

  const designed = (name: string, kind: FomKind) => {
    const frame: FomNode = {
      key: 'nav',
      fingerprint: null,
      name,
      kind,
      box: {x: 0, y: 0, w: 600, h: 48},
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
      clips: null,
      radius: null,
      children: [],
    }
    return {root: frame, byKey: {nav: frame}}
  }

  const rendered = (tag: string, role: string | null) => {
    const node: DomNode = {
      key: '0',
      fingerprint: null,
      tag,
      box: {x: 0, y: 0, w: 600, h: 48},
      text: null,
      textBoxes: null,
      rendered: null,
      marks: [],
      role,
      label: null,
      children: [],
    }
    return {root: node, byKey: {'0': node}}
  }

  const styled = () => {
    const node: CssomNode = {key: '0', fingerprint: null, declarations: [], properties: {}, container: null}
    return {root: node, byKey: {'0': node}}
  }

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

  const read = (input: {
    readonly name: string
    readonly tag: string
    readonly kind?: FomKind
    readonly role?: string
  }) => {
    const edges = [pairedTo('nav', '0')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const design = designed(input.name, input.kind ?? 'frame')
    const page = rendered(input.tag, input.role ?? null)
    const cssom = styled()
    const measured: Measured = {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: page,
      cssom,
      stamps: NO_STAMPS,
    }
    const hints = readHints({
      design,
      page,
      cssom,
      mapping,
      dialect: NO_DIALECT,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    const stated = readStated({design, page: measured, mapping})
    const deltas = deltaMachine(
      {
        hash: 'one',
        agreements: scoreAgreements(stated),
        design,
        stated,
        hints,
        observed: [measured],
        pairs: edges,
        standings: edges.map(standing),
        region: REGION,
      },
      null,
    ).deltas
    const mine = (kind: string): boolean => kind === 'control'
    return {hints: hints.filter((hint) => mine(hint.kind)), deltas: deltas.filter((delta) => mine(delta.hint.kind))}
  }

  it('asks the element to take the role the design names and reports the role the page took instead, names the behaviours that role carries, says nothing of a group or a shape named after a control, of a name that names no control, or of a tag that already takes the role, reports a role no tag takes as advisory and a role the page declared of its own as a departure, and states the whole of it through the hint union', () => {
    const named = read({name: 'NAV', tag: 'div'})

    expect(named.hints).toMatchObject([
      {
        kind: 'control',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: 'nav'},
        role: 'navigation',
        behaviours: [],
      },
    ])
    expect(named.deltas).toMatchObject([{honoured: 'violated', observed: 'generic'}])

    const slider = read({name: 'Slider', tag: 'div'})

    expect(
      slider.hints,
      'the behaviours the role carries are named where the design names a control the page renders as a plain box',
    ).toMatchObject([{role: 'slider', behaviours: ['drag', 'arrow-keys']}])
    expect(slider.deltas).toMatchObject([{honoured: 'advisory', observed: 'generic'}])

    const grouped = read({name: 'Link', kind: 'group', tag: 'div'})

    expect(grouped.hints, 'a group states no control, only the layer it bags').toEqual([])
    expect(grouped.deltas).toEqual([])

    const shaped = read({name: 'Input', kind: 'vector', tag: 'div'})

    expect(shaped.hints, 'a rectangle is the surface a control sits on and not the control').toEqual([])
    expect(shaped.deltas).toEqual([])

    const untaken = read({name: 'Checkbox', kind: 'instance', tag: 'div'})

    expect(
      untaken.hints,
      'a role no tag takes is advisory, because the page can carry it on a node below the one the design paired to',
    ).toMatchObject([{role: 'checkbox', behaviours: ['toggle']}])
    expect(untaken.deltas).toMatchObject([{honoured: 'advisory', observed: 'generic'}])

    const declared = read({name: 'Checkbox', kind: 'instance', tag: 'div', role: 'switch'})

    expect(
      declared.hints,
      'a page that declares a role of its own took one role over the one the design named, which is a departure',
    ).toMatchObject([{role: 'checkbox'}])
    expect(declared.deltas).toMatchObject([{honoured: 'violated', observed: 'switch'}])

    const taken = read({name: 'NAV', tag: 'nav'})

    expect(taken.hints, 'the tag the page renders already takes the role the design names').toEqual([])
    expect(taken.deltas).toEqual([])

    const unnamed = read({name: 'Card', tag: 'div'})

    expect(unnamed.hints, 'a name that names no control is not a role to guess at').toEqual([])
    expect(unnamed.deltas).toEqual([])

    const stated = {
      kind: 'control',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      role: 'slider',
      behaviours: ['drag', 'arrow-keys'],
    }

    expect(
      ControlSchema.safeParse(stated).success,
      'the hint names the role the element must take and what the design implies it does',
    ).toBe(true)
    expect(
      ControlSchema.safeParse({...stated, behaviours: ['scrub']}).success,
      'and refuses a behaviour outside the closed set',
    ).toBe(false)

    const target = {model: 'dom', key: 'n1'}
    const design = {model: 'fom', key: 'n1'}
    const weight = {token: 'border.width.thin', as: 'border'}
    const control = {kind: 'control', target, design, role: 'combobox', behaviours: ['type', 'open-menu', 'select']}
    const stroke = {
      kind: 'stroke',
      target,
      design,
      align: 'center',
      weight,
      color: {token: 'border.subtle', as: 'border-subtle'},
      sides: [],
    }
    const effect = {
      kind: 'effect',
      target,
      design,
      layers: [{layer: 'layer-blur', radius: {token: 'blur.sm', as: 'blur-sm'}}],
    }

    expect(HintSchema.safeParse(control).success, 'and reaches the agent through the hint union').toBe(true)
    expect(HintSchema.safeParse(stroke).success, 'beside the stroke').toBe(true)
    expect(HintSchema.safeParse(effect).success, 'and the effect').toBe(true)
    expect(HINT_KINDS).toContain('control')
  })
})
