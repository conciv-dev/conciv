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
        stated,
        hints,
        observed: [measured],
        pairs: edges,
        region: REGION,
      },
      null,
    ).deltas
    const mine = (kind: string): boolean => kind === 'control'
    return {hints: hints.filter((hint) => mine(hint.kind)), deltas: deltas.filter((delta) => mine(delta.hint.kind))}
  }

  it('asks the element to take the role the design names, and reports the role the page took instead', () => {
    const built = read({name: 'NAV', tag: 'div'})

    expect(built.hints).toMatchObject([
      {
        kind: 'control',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: 'nav'},
        role: 'navigation',
        behaviours: [],
      },
    ])
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: 'generic'}])
  })

  it('names the behaviours the role carries, where the design names a control the page renders as a plain box', () => {
    const built = read({name: 'Slider', tag: 'div'})

    expect(built.hints).toMatchObject([{role: 'slider', behaviours: ['drag', 'arrow-keys']}])
    expect(built.deltas).toMatchObject([{honoured: 'advisory', observed: 'generic'}])
  })

  it('says nothing about a group named after a control, because a group states no control, only the layer it bags', () => {
    const built = read({name: 'Link', kind: 'group', tag: 'div'})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('says nothing about the shape under a field, because a rectangle is the surface a control sits on and not the control', () => {
    const built = read({name: 'Input', kind: 'vector', tag: 'div'})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('reports a role no tag takes as advisory, because the page can carry it on a node below the one the design paired to', () => {
    const built = read({name: 'Checkbox', kind: 'instance', tag: 'div'})

    expect(built.hints).toMatchObject([{role: 'checkbox', behaviours: ['toggle']}])
    expect(built.deltas).toMatchObject([{honoured: 'advisory', observed: 'generic'}])
  })

  it('reports a departure where the page declares a role of its own, because it took one role over the one the design named', () => {
    const built = read({name: 'Checkbox', kind: 'instance', tag: 'div', role: 'switch'})

    expect(built.hints).toMatchObject([{role: 'checkbox'}])
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: 'switch'}])
  })

  it('says nothing where the tag the page renders already takes the role the design names', () => {
    const built = read({name: 'NAV', tag: 'nav'})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('says nothing about a design node whose name names no control, rather than guessing a role for it', () => {
    const built = read({name: 'Card', tag: 'div'})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('names the role the element must take and what the design implies it does', () => {
    const hint = {
      kind: 'control',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      role: 'slider',
      behaviours: ['drag', 'arrow-keys'],
    }
    expect(ControlSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a behaviour outside the closed set', () => {
    const hint = {
      kind: 'control',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      role: 'slider',
      behaviours: ['scrub'],
    }
    expect(ControlSchema.safeParse(hint).success).toBe(false)
  })

  it('reaches the agent through the hint union, beside the stroke and the effect', () => {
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
    expect(HintSchema.safeParse(control).success).toBe(true)
    expect(HintSchema.safeParse(stroke).success).toBe(true)
    expect(HintSchema.safeParse(effect).success).toBe(true)
    expect(HINT_KINDS).toContain('control')
  })
})
