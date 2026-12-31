import {describe, expect, it} from 'vitest'
import {mappedTo, pairedTo} from '../utils/paired.js'
import type {Region} from '../../src/tools/schemas.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {ControlSchema} from '../../src/hints/control.js'
import {readHints} from '../../src/hints/hint-reader.js'
import {readDeltas} from '../../src/check/read-deltas.js'
import {NO_DIALECT} from '../../src/pairing/tolerances.js'
import {HINT_KINDS, HintSchema} from '../../src/hints/hint.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {CssomNode, DomNode, FomKind, FomNode, Measured} from '../../src/model/nodes.js'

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
      ink: null,
      variants: {},
      clips: null,
      radius: null,
      children: [],
    }
    return {root: frame, byKey: {nav: frame}}
  }

  const elementAt = (input: {readonly key: string; readonly tag: string; readonly role: string | null}): DomNode => ({
    key: input.key,
    fingerprint: null,
    tag: input.tag,
    box: {x: 0, y: 0, w: 600, h: 48},
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: input.role,
    label: null,
    children: [],
  })

  const rendered = (tag: string, role: string | null, below?: string) => {
    const held = below === undefined ? [] : [elementAt({key: '0/0', tag: below, role: null})]
    const node: DomNode = {...elementAt({key: '0', tag, role}), children: held}
    const byKey: Record<string, DomNode> = {'0': node}
    for (const child of held) byKey[child.key] = child
    return {root: node, byKey}
  }

  const styled = () => {
    const node: CssomNode = {key: '0', fingerprint: null, declarations: [], properties: {}, container: null}
    return {root: node, byKey: {'0': node}}
  }

  const read = (input: {
    readonly name: string
    readonly tag: string
    readonly kind?: FomKind
    readonly role?: string
    readonly below?: string
  }) => {
    const edges = [pairedTo('nav', '0')]
    const mapping = mappedTo(edges)
    const design = designed(input.name, input.kind ?? 'frame')
    const page = rendered(input.tag, input.role ?? null, input.below)
    const cssom = styled()
    const measured: Measured = {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: page,
      cssom,
      stamps: NO_STAMPS,
    }
    const {hints} = readHints({
      design,
      page,
      cssom,
      mapping,
      dialect: NO_DIALECT,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    const deltas = readDeltas({design, hints, mapping, page: measured, region: REGION})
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

    const composed = read({name: 'Input', kind: 'instance', tag: 'div', below: 'input'})

    expect(
      composed.hints,
      'a design frame built as a shell around the control it names is a page that takes the role, on the element under the one the design paired to',
    ).toEqual([])
    expect(composed.deltas, 'and a control that works is charged to nobody').toEqual([])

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
