import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Edge, Score} from '../../src/model/edge.js'
import type {AnyNode, DomNode, FomNode} from '../../src/model/nodes.js'
import type {Ref} from '../../src/model/ref.js'
import type {Tree} from '../../src/model/tree.js'
import {absorbedUnits, designUnits, pageUnits, unitKeys} from '../../src/pairing/canonical.js'
import {coverResidue, readCarriable} from '../../src/pairing/cover.js'
import {readInverts, readLineage} from '../../src/pairing/settled.js'
import {readPlaced} from '../../src/pairing/sides.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {readNesting} from '../../src/pairing/wrappers.js'
import {everyNodeApart} from '../utils/paired.js'
import {composedPairing} from '../utils/pairing.js'

describe('the canonicalization', () => {
  it('absorbs an icon into one unit, joins a split text run, looks through a group that paints nothing, and records every member under its unit', () => {
    const box = {x: 0, y: 0, w: 10, h: 10}
    const dom = (key: string, tag: string, children: readonly DomNode[] = []): DomNode => ({
      key,
      fingerprint: null,
      tag,
      box,
      text: null,
      textBoxes: null,
      rendered: null,
      marks: [],
      role: null,
      label: null,
      children,
    })
    const fom = (key: string, kind: FomNode['kind'], children: readonly FomNode[] = []): FomNode => ({
      key,
      fingerprint: null,
      name: key,
      kind,
      box,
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
      children,
    })
    const readTree = <N extends {readonly key: string; readonly children: readonly N[]}>(root: N): Tree<N> => {
      const byKey: Record<string, N> = {}
      const walk = (node: N) => {
        byKey[node.key] = node
        for (const child of node.children) walk(child)
      }
      walk(root)
      return {root, byKey}
    }
    const page = readTree(
      dom('body', 'div', [
        dom('icon', 'svg', [dom('path1', 'path'), dom('path2', 'path')]),
        dom('line', 'p', [dom('span1', 'span'), dom('span2', 'span'), dom('button', 'button'), dom('span3', 'span')]),
      ]),
    )
    const design = readTree(
      fom('frame', 'frame', [
        fom('mark', 'vector', [fom('stroke', 'vector')]),
        fom('wrapper', 'group', [fom('title', 'text')]),
      ]),
    )

    expect(pageUnits(page)).toEqual([
      {unit: 'icon', member: 'path1', level: 1},
      {unit: 'icon', member: 'path2', level: 1},
      {unit: 'span1', member: 'span2', level: 1},
    ])
    expect(designUnits(design)).toEqual([
      {unit: 'mark', member: 'stroke', level: 1},
      {unit: 'frame', member: 'wrapper', level: 1},
    ])
    expect(unitKeys(pageUnits(page)).get('path2')).toBe('icon')

    const recorded = absorbedUnits('dom-dom', pageUnits(page))
    const [first] = recorded.edges

    expect(recorded.edges).toHaveLength(3)
    expect(first?.left).toEqual({model: 'dom', key: 'path1'})
    expect(first?.right).toEqual({model: 'dom', key: 'icon'})
    expect(first?.relation).toBe('part-of')
    expect(first?.cover).toEqual({id: 'dom:icon', level: 1})
    expect(recorded.standings).toHaveLength(3)
  })
})

describe('the edge cover', () => {
  const price = 1
  const score = (total: number): Score => ({total, terms: {overlap: total}})
  const solve = (input: {
    readonly left: readonly Ref[]
    readonly right: readonly Ref[]
    readonly of: (node: Ref) => readonly Ref[]
    readonly at: (left: Ref, right: Ref) => Score | null
  }) => {
    const costs = {left: input.left, right: input.right, of: input.of, at: input.at, differs: everyNodeApart}
    return Effect.runPromise(assignmentSolver({costs, refuse: () => price, deadline: {ms: 30_000}})).then((solved) => ({
      solved,
      costs,
    }))
  }
  const frame: Ref = {model: 'fom', key: 'f1'}
  const parts: readonly Ref[] = [
    {model: 'dom', key: 'd1'},
    {model: 'dom', key: 'd2'},
    {model: 'dom', key: 'd3'},
  ]

  it('joins the page nodes the assignment left over to the pair their best candidate already decided', async () => {
    const totals: Readonly<Record<string, number>> = {d1: 3, d2: 2, d3: 2}
    const {solved, costs} = await solve({
      left: [frame],
      right: parts,
      of: (node) => (node.model === 'fom' ? parts : [frame]),
      at: (left, right) => score(totals[right.key] ?? 0),
    })

    expect(solved.value.edges).toHaveLength(1)

    const covered = coverResidue({solved: solved.value, costs, refuse: () => price})
    const levels = covered.edges.map((edge) => edge.cover?.level ?? null)

    expect(covered.edges).toHaveLength(3)
    expect(covered.refused).toEqual([])
    expect(new Set(covered.edges.map((edge) => edge.cover?.id))).toEqual(new Set(['fom:f1']))
    expect(levels.toSorted()).toEqual([0, 1, 1])
    expect(new Set(covered.edges.map((edge) => edge.relation))).toEqual(new Set(['contains']))
    expect(covered.edges.map((edge) => edge.right.key).toSorted()).toEqual(['d1', 'd2', 'd3'])
  })

  it('keeps a row on its own element when an unpaired logo has the stronger claim to an SVG', async () => {
    const {pairing} = await Effect.runPromise(composedPairing())
    const logo: Ref = {model: 'fom', key: 'logo'}
    const left = [frame, logo]
    const right: Ref[] = ['row', 'svg', 'filler'].map((key) => ({model: 'dom', key}))
    const costs = {
      left,
      right,
      of: (node: Ref) => (node.model === 'fom' ? right : left),
      at: (one: Ref, other: Ref) => {
        if (other.key === 'row') return score(one.key === frame.key ? 3.84 : 0.33)
        return score(one.key === frame.key ? 0.61 : 1.39)
      },
      differs: everyNodeApart,
    }
    const refuse = (node: Ref) => (node.model === 'fom' ? 2.47 : 0.36)
    const solved = await Effect.runPromise(pairing.solver({costs, refuse, deadline: {ms: 30_000}}))
    const input = {solved: solved.value, costs, refuse, units: new Map([['filler', 'row']])}
    const [cover] = pairing.covers
    const covered = cover?.(input)

    expect(covered?.edges.map((edge) => edge.right.key)).toEqual(['row', 'filler'])
    expect(covered?.refused.map((entry) => entry.node)).toEqual([logo])
  })

  it('leaves a one-to-one page exactly as the assignment settled it, refusal included', async () => {
    const left: readonly Ref[] = [frame, {model: 'fom', key: 'f2'}, {model: 'fom', key: 'f3'}]
    const right: readonly Ref[] = [
      {model: 'dom', key: 'd1'},
      {model: 'dom', key: 'd2'},
    ]
    const fits: Readonly<Record<string, string>> = {f1: 'd1', f2: 'd2'}
    const {solved, costs} = await solve({
      left,
      right,
      of: (node) => (node.model === 'fom' ? right : left),
      at: (one, other) => score(fits[one.key] === other.key ? 3 : 0.5),
    })

    expect(solved.value.edges).toHaveLength(2)
    expect(solved.value.refused.map((refusal) => refusal.node.key)).toEqual(['f3'])

    const covered = coverResidue({solved: solved.value, costs, refuse: () => price})

    expect(covered.edges).toEqual(solved.value.edges)
    expect(covered.refused).toEqual(solved.value.refused)

    const onto: Ref = {model: 'dom', key: 'd1'}
    const absorbed = coverResidue({
      solved: solved.value,
      costs,
      refuse: () => price,
      absorbs: (node) => (node.key === 'f3' ? onto : null),
    })
    const carried = absorbed.edges.find((edge) => edge.left.key === 'f3')

    expect(absorbed.refused).toEqual([])
    expect(carried?.right).toEqual(onto)
    expect(carried?.relation).toBe('part-of')
    expect(carried?.reason).toEqual({by: 'carried', from: frame})
    expect(carried?.cover).toEqual({id: 'dom:d1', level: 1})
    expect(carried?.margin).toBe(0)
    expect(absorbed.edges.find((edge) => edge.left.key === 'f1')?.cover).toEqual({id: 'dom:d1', level: 0})
  })

  it('pairs two nodes the assignment left over with each other when each is the other best remaining candidate, and leaves a leftover pair that beats neither price refused', async () => {
    const left: readonly Ref[] = [
      {model: 'fom', key: 'worth'},
      {model: 'fom', key: 'thin'},
    ]
    const right: readonly Ref[] = [
      {model: 'dom', key: 'badge'},
      {model: 'dom', key: 'rule'},
    ]
    const together: Readonly<Record<string, string>> = {worth: 'badge', thin: 'rule'}
    const totals: Readonly<Record<string, number>> = {worth: 1.5, thin: 0.5}
    const {solved, costs} = await solve({
      left,
      right,
      of: (node) =>
        node.model === 'fom'
          ? right.filter((other) => together[node.key] === other.key)
          : left.filter((other) => together[other.key] === node.key),
      at: (one, other) => score(together[one.key] === other.key ? (totals[one.key] ?? 0) : 0),
    })

    expect(solved.value.edges).toEqual([])
    expect(solved.value.refused.map((refusal) => refusal.node.key).toSorted()).toEqual(['thin', 'worth'])

    const covered = coverResidue({solved: solved.value, costs, refuse: () => price})
    const [paired] = covered.edges

    expect(covered.edges).toHaveLength(1)
    expect(paired?.left).toEqual({model: 'fom', key: 'worth'})
    expect(paired?.right).toEqual({model: 'dom', key: 'badge'})
    expect(paired?.relation).toBe('equivalent')
    expect(paired?.cover).toBeUndefined()
    expect(paired?.reason.by).toBe('residue')
    expect(covered.refused.map((refusal) => refusal.node.key)).toEqual(['thin'])
  })
})

describe('what the cover will carry a leftover onto', () => {
  const box = {x: 0, y: 0, w: 10, h: 10}
  const fom = (key: string, kind: FomNode['kind'], children: readonly FomNode[] = []): FomNode => ({
    key,
    fingerprint: null,
    name: key,
    kind,
    box,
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
    children,
  })
  const dom = (key: string, tag: string, children: readonly DomNode[] = []): DomNode => ({
    key,
    fingerprint: null,
    tag,
    box,
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children,
  })
  const readTree = <N extends AnyNode & {readonly key: string; readonly children: readonly N[]}>(root: N): Tree<N> => {
    const byKey: Record<string, N> = {}
    const walk = (node: N) => {
      byKey[node.key] = node
      for (const child of node.children) walk(child)
    }
    walk(root)
    return {root, byKey}
  }

  it('carries a design wrapper onto the page node its only child anchors, keeps carrying a descendant onto its ancestor pair, still refuses a container that holds more than that child, and refuses a partner sitting above the pair of its own parent', () => {
    const design = readTree(
      fom('card', 'frame', [
        fom('title', 'text'),
        fom('buttons', 'frame', [fom('label', 'text', [fom('glyph', 'vector')])]),
      ]),
    )
    const page = readTree(dom('body', 'div', [dom('button', 'button')]))
    const anchor: Edge = {
      kind: 'fom-dom',
      left: {model: 'fom', key: 'label'},
      right: {model: 'dom', key: 'button'},
      relation: 'equivalent',
      reason: {by: 'vote', ballots: []},
      confidence: 1,
      margin: 1,
      moved: null,
    }
    const lineage = {left: readLineage(design), right: readLineage(page)}
    const inverts = readInverts({...lineage, edges: [anchor]})
    const carriable = readCarriable({
      edges: [anchor],
      lineage,
      wrapping: readNesting({side: readPlaced(design), lineage: readLineage(design)}),
      inverts,
    })
    const partner: Ref = {model: 'dom', key: 'button'}
    const asked = (key: string) => carriable({node: {model: 'fom', key}, partner})

    expect(asked('buttons')).toEqual({carried: 'joined', relation: 'contains'})
    expect(asked('glyph')).toEqual({carried: 'joined', relation: 'part-of'})
    expect(asked('card').carried).toBe('refused')
    expect(inverts({left: 'glyph', right: 'body'})).toBe(
      'glyph would pair to body, which sits above button, the pair of its own parent label',
    )
    expect(inverts({left: 'glyph', right: 'button'})).toBeNull()
    expect(inverts({left: 'card', right: 'body'})).toBeNull()
    expect(inverts({left: 'buttons', right: 'body'})).toBeNull()
    expect(carriable({node: {model: 'fom', key: 'glyph'}, partner: {model: 'dom', key: 'body'}}).carried).toBe(
      'refused',
    )
  })
})
