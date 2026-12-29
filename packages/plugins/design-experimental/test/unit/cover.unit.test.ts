import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Edge, Score} from '../../src/model/edge.js'
import {reviveMapping, type Mapping} from '../../src/model/mapping.js'
import type {AnyNode, DomNode, FomNode} from '../../src/model/nodes.js'
import type {Ref} from '../../src/model/ref.js'
import type {Tree} from '../../src/model/tree.js'
import {absorbedUnits, designUnits, pageUnits, unitKeys} from '../../src/pairing/canonical.js'
import {coverResidue, readCarriable} from '../../src/pairing/cover.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {readInverts, readLineage} from '../../src/pairing/settled.js'
import {readPlaced} from '../../src/pairing/sides.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {readNesting} from '../../src/pairing/wrappers.js'
import {mappingOfRows, rowsOfMapping} from '../../src/store/rows.js'
import {framed} from '../utils/nodes.js'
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

  it('prefers more pairs only when the whole assignments cost the same', async () => {
    const left: Ref[] = ['a', 'b', 'c'].map((key) => ({model: 'fom', key}))
    const right = parts.slice(0, 2)
    const assigned = async (totals: Readonly<Record<string, number>>) => {
      const {solved} = await solve({
        left,
        right,
        of: () => right,
        at: (one, other) => score(totals[one.key + other.key] ?? 0),
      })
      return solved.value.edges.map((edge) => [edge.left.key, edge.right.key])
    }

    expect(await assigned({ad1: 2, bd1: 1}), 'a free pair ties the two refusals').toEqual([['a', 'd1']])
    const offers = {ad1: 4, bd1: 6, bd2: 4, cd1: 1, cd2: 1}
    expect(await assigned(offers), '4 + 4 ties 6 plus two refusals at 1 each').toEqual([
      ['a', 'd1'],
      ['b', 'd2'],
    ])
    expect(await assigned({...offers, bd1: 6.000000000000001})).toEqual([['b', 'd1']])
  })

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

  it('keeps the Navbar logo on its identical box even though the combined refusal price exceeds its score', async () => {
    const logo: Ref = {model: 'fom', key: '2821:4537'}
    const link: Ref = {model: 'dom', key: '/S0QHjA/eYC34Q/-ZGVZA/et_xlA'}
    const design = {node: logo, box: {x: 144, y: 20, w: 147, h: 40}, price: 3.186324393838908}
    const page = {node: link, box: {x: 144, y: 20, w: 147, h: 40}, price: 1.0065865120552986}
    const ballot = {
      total: 4.160887404752856,
      terms: {structure: 0.5, geometry: 2.3757873220559884, family: 0.7476033663560042, extent: 0.5374967163408627},
    }
    const costs = {
      left: [design.node],
      right: [page.node],
      of: (node: Ref) => (node.model === 'fom' ? [page.node] : [design.node]),
      at: () => ballot,
      differs: everyNodeApart,
    }
    const refuse = (node: Ref) => (node.model === 'fom' ? design.price : page.price)
    const {value: solved} = await Effect.runPromise(assignmentSolver({costs, refuse, deadline: {ms: 30_000}}))
    const covered = coverResidue({solved, costs, refuse, band: MEASURED_BAND})

    expect(design.box).toEqual(page.box)
    expect(
      covered.edges,
      'Navbar 387 clears each price separately. 4.160887 − (3.186324 + 1.006587) = −0.032024. ' +
        'Strict joint refusal removed 403 pairs and cost 286 design nodes their seats, including 30 exact-box matches.',
    ).toMatchObject([{left: logo, right: link}])
  })

  it('seats a design frame and the frame inside it on the two page elements that draw them, in that order', async () => {
    const outer: Ref = {model: 'fom', key: '2071:11929'}
    const inner: Ref = {model: 'fom', key: '2071:11930'}
    const card: Ref = {model: 'dom', key: '/S0QHjA/-zU27w/496jZQ/_uii0Q/X1lxzg/UcQc4A'}
    const rule: Ref = {model: 'dom', key: '/S0QHjA/-zU27w/496jZQ/_uii0Q/X1lxzg/UcQc4A/RPq3fg'}
    const totals: Readonly<Record<string, number>> = {
      [`${outer.key}|${card.key}`]: 3.70383619896844,
      [`${outer.key}|${rule.key}`]: 3.8208484260915,
      [`${inner.key}|${card.key}`]: 3.62253304270038,
      [`${inner.key}|${rule.key}`]: 3.72491808957565,
    }
    const left = [outer, inner]
    const right = [card, rule]
    const nested = (one: Ref, other: Ref) => one.key.startsWith(`${other.key}/`) || other.key.startsWith(`${one.key}/`)
    const costs = {
      left,
      right,
      of: (node: Ref) => (node.model === 'fom' ? right : left),
      at: (one: Ref, other: Ref) => score(totals[`${one.key}|${other.key}`] ?? 0),
      differs: (one: Ref, other: Ref) => one.key !== other.key && !nested(one, other),
    }
    const refuse = (node: Ref) => (node.model === 'fom' ? 3.6 : 0.9)
    const {value: solved} = await Effect.runPromise(assignmentSolver({costs, refuse, deadline: {ms: 30_000}}))
    const under = (node: Ref) => (node.key === inner.key ? 1 : 0)
    const encloses = (over: Ref, node: Ref) => over.key === outer.key && node.key === inner.key
    const above = (over: Ref, node: Ref) => node.key.startsWith(`${over.key}/`)
    const covered = coverResidue({solved, costs, refuse, under, encloses, above, band: MEASURED_BAND})

    expect(solved.edges, 'both nodes cost more to seat than to refuse, so the residue is what seats them').toEqual([])
    expect(
      covered.edges.map((edge) => [edge.left.key, edge.right.key, edge.cover?.level ?? null]),
      'features /features revision 411. Both design nodes state the same 368x304 box, so only the nesting tells ' +
        'them apart: the page draws the outer card 369.34x310 and the inner rule 367.34x308, and both design nodes ' +
        'score the inner higher — 3.8208484260915 against 3.70383619896844 for 2071:11929, 3.72491808957565 ' +
        'against 3.62253304270038 for 2071:11930. Taking the best pair first gives the parent the inner element ' +
        '(3.8208484260915 − 3.72491808957565 = 0.09593033651585 over its own child) and leaves the child the ' +
        'outer, which is an inversion, and it is also the richer assignment: 3.8208484260915 + 3.62253304270038 ' +
        '= 7.44338146879188 against 7.42875428854409 for the order-preserving one, a margin of ' +
        '0.01462718024779. Score alone therefore picks the inversion, and only the nesting refuses it. At ' +
        'revision 401 neither seat was taken: 2071:11929 held the inner element and 2071:11930 was carried onto ' +
        'it at cover level 1, the page card seated nothing, and the check read that card\u2019s 1px --border, its ' +
        '12px radius and its 40px padding off the inner element, three violated departures placed at ' +
        'features.tsx:68 instead of features.tsx:67.',
    ).toEqual([
      [inner.key, rule.key, null],
      [outer.key, card.key, null],
    ])
    expect(covered.refused).toEqual([])
  })

  it('keeps both refusal prices and the credit a free mutual winner received from its parent', async () => {
    const {pairing} = await Effect.runPromise(composedPairing())
    const image: Ref = {model: 'dom', key: 'image'}
    const refuse = (node: Ref) => (node.model === 'fom' ? 3.26 : 0.5)
    const costs = {
      left: [frame],
      right: [image],
      of: (node: Ref) => (node.model === 'fom' ? [image] : [frame]),
      at: () => score(3.08),
      differs: everyNodeApart,
    }
    const {value: solved} = await Effect.runPromise(pairing.solver({costs, refuse, deadline: {ms: 30_000}}))
    const covered = coverResidue({solved, costs, refuse, parentSupport: () => () => 0})
    const mapping = await Effect.runPromise(
      pairing.stabiliser({
        kind: 'fom-dom',
        fresh: covered.edges,
        refused: covered.refused,
        previous: null,
        band: MEASURED_BAND,
        revision: '1',
        inverts: () => null,
      }),
    )
    const edges = rowsOfMapping(mapping, {project: 'site', route: '/', design: {file: 'design', node: frame.key}})
    const prices = {
      candidateKey: image.key,
      score: 3.08,
      left: 3.26,
      right: 0.5,
      gain: 3.08 - (3.26 + 0.5),
      parentCredit: 0,
    }
    expect(edges).toMatchObject([{state: 'orphan', refusedWhy: 'priced-out', reasonDetail: {prices, eccentricity: 0}}])
    const saved = mappingOfRows({edges, ballots: [], revision: '1', fingerprints: null})
    expect(saved.standings[0]?.standing).toMatchObject({why: 'priced-out', prices})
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
    expect(covered.refused[0]?.contestedBy).toEqual([
      {candidateKey: 'd1', leftKey: 'f1', reason: 'vote'},
      {candidateKey: 'd2', leftKey: 'f2', reason: 'vote'},
    ])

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
    expect(solved.value.refused.find((entry) => entry.node.key === 'worth')).toMatchObject({
      why: 'priced-out',
      prices: {candidateKey: 'badge', score: 1.5, left: price, right: price, gain: -0.5},
    })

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

  const pair = (left: Tree<FomNode>, right: Tree<DomNode>, previous: Mapping | null = null) =>
    Effect.gen(function* () {
      const {pairing} = yield* composedPairing()
      return yield* runPairing({
        kind: 'fom-dom',
        left,
        right,
        pairing,
        seeds: [],
        previous,
        explained: null,
        carried: null,
        deadline: {ms: 30_000},
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        keep: CANDIDATES_KEPT,
        revision: 'r1',
      })
    })

  it('pairs both nodes of identical two-node trees', async () => {
    const outer = {...box, w: 100, h: 100}
    const design = readTree({...fom('outer', 'frame', [fom('inner', 'frame')]), box: outer})
    const page = readTree({...dom('panel', 'div', [dom('icon', 'span')]), box: outer})
    const {value} = await Effect.runPromise(pair(design, page))

    expect(value.edges.map((edge) => [edge.left.key, edge.right.key, edge.relation])).toEqual([
      ['inner', 'icon', 'equivalent'],
      ['outer', 'panel', 'equivalent'],
    ])
  })

  it('pairs a form across intervening button labels and remembers when a missing button was last paired', async () => {
    const form = {x: 0, y: 0, w: 428, h: 420}
    const rows = Array.from({length: 5}, (_, at) => ({...form, y: 35 + at * 70, h: 36}))
    const buttons = (row: typeof form) => [0, 220].map((x) => ({...row, x, w: 208}))
    const design = rows.map((row, at) => ({
      ...fom(
        `row${at}`,
        'frame',
        buttons(row).map((bounds) => ({
          ...fom(`social${at}-${bounds.x}`, 'instance'),
          box: bounds,
        })),
      ),
      box: row,
    }))
    const page = rows.map((row, at) => ({
      ...dom(
        `group${at}`,
        'div',
        buttons(row).map((bounds) => ({
          ...dom(`button${at}-${bounds.x}`, 'button', [
            {...dom(`icon${at}-${bounds.x}`, 'img'), box: {...bounds, x: bounds.x + 16, w: 16, h: 16}},
          ]),
          text: 'Sign in',
          box: bounds,
        })),
      ),
      box: row,
    }))
    const label = (text: string, y: number) =>
      framed({key: text, kind: 'text', text, box: {...form, y, h: 20}, children: []})
    const welcome = label('Welcome', 0)
    const next = label('Continue', 400)
    const paragraph = (node: FomNode) => ({...dom(node.key, 'p'), text: node.key, box: node.box})
    const left = readTree({...fom('form', 'frame', [welcome, ...design, next]), box: form})
    const right = readTree({...dom('card', 'form', [paragraph(welcome), ...page, paragraph(next)]), box: form})
    const {value} = await Effect.runPromise(pair(left, right))
    const seat = (key: string) => value.edges.find((edge) => edge.left.key === key)
    expect(seat('form')?.reason.by).toBe('residue')
    expect(seat('row0')?.reason.by).toBe('residue')
    expect(seat('social0-0')).toMatchObject({right: {key: 'button0-0'}, reason: {by: 'residue'}})
    expect(seat('social0-220')?.right.key).toBe('button0-220')

    const target = {project: 'site', route: '/', design: {file: 'design', node: 'form'}}
    const empty = readTree(dom('body', 'body'))
    const absent = await Effect.runPromise(pair(left, empty))
    expect(rowsOfMapping(absent.value, target).find((row) => row.leftKey === 'form')?.refusedWhy).toBe('unbuilt')
    const lost = await Effect.runPromise(pair(left, empty, value))
    const edges = rowsOfMapping(lost.value, target)
    const button = edges.find((row) => row.leftKey === 'social0-0')
    expect(button).toMatchObject({state: 'lost', runs: 0, missing: 1, reasonDetail: {lastPairedRevision: 'r1'}})
    const stored = reviveMapping(mappingOfRows({edges, ballots: [], revision: 'r2', fingerprints: null}))
    const again = await Effect.runPromise(pair(left, empty, stored))
    expect(rowsOfMapping(again.value, target).find((row) => row.leftKey === 'social0-0')).toMatchObject({
      state: 'lost',
      missing: 2,
      reasonDetail: {lastPairedRevision: 'r1'},
    })
  })

  it('anchors nested frames in the assignment and keeps them on their own elements when the page draws more descendants', async () => {
    const outer = {...box, w: 100, h: 100}
    const nestedDesign = readTree({...fom('outer', 'frame', [fom('inner', 'frame')]), box: outer})
    const nestedPage = readTree({...dom('panel', 'div', [dom('icon', 'span')]), box: outer})
    const identical = await Effect.runPromise(pair(nestedDesign, nestedPage))
    expect(
      identical.value.edges.map((edge) => [edge.left.key, edge.right.key, edge.relation, edge.reason.by]),
      'both pairs clear the assignment price before the cover can recover them',
    ).toEqual([
      ['inner', 'icon', 'equivalent', 'vote'],
      ['outer', 'panel', 'equivalent', 'vote'],
    ])

    const frame = {x: 0, y: 0, w: 375, h: 732}
    const nav = {...frame, h: 76}
    const banner = {...frame, y: 76, h: 656}
    const rows = Array.from({length: 4}, (_, at) => ({x: 16, y: 80 + at * 30, w: 340, h: 25}))
    const item = (bounds: typeof frame, at: number) => ({...fom(`item${at}`, 'frame'), box: bounds})
    const part = (bounds: typeof frame, at: number) => ({
      ...dom(`part${at}`, 'div', [{...dom(`icon${at}`, 'span'), box: {...bounds, w: 18}}]),
      box: bounds,
    })
    const wrapper = fom('wrapper', 'frame', [
      {...fom('nav', 'frame'), box: nav},
      {...fom('banner', 'frame', rows.map(item)), box: banner},
    ])
    const div = dom('div', 'div', [
      {...dom('header', 'header'), box: nav},
      {...dom('section', 'section', rows.map(part)), box: banner},
    ])
    const left = readTree({...fom('root', 'frame', [{...wrapper, box: frame}]), box: frame})
    const main = {...dom('main', 'main', [{...div, box: frame}]), box: frame}
    const right = readTree({...dom('body', 'body', [main]), box: frame})
    const {value} = await Effect.runPromise(pair(left, right))
    const seats = value.edges.filter(
      (edge) => edge.kind === 'fom-dom' && ['root', 'wrapper', 'banner'].includes(edge.left.key),
    )
    expect(seats.map((edge) => [edge.left.key, edge.right.key, edge.relation])).toEqual([
      ['banner', 'section', 'equivalent'],
      ['root', 'main', 'equivalent'],
      ['wrapper', 'div', 'equivalent'],
    ])

    for (const w of [80, 48]) {
      const card = {x: 16, y: 32, w, h: 636}
      const fields = Array.from({length: 13}, (_, at) => ({...card, y: card.y + at * 32, h: 24}))
      const design = {...frame, h: 700}
      const page = {...frame, h: 702}
      const band = {...wrapper, box: design, children: [{...fom('banner', 'frame', fields.map(item)), box: card}]}
      const content = {...div, box: page, children: [{...dom('section', 'section', fields.map(part)), box: card}]}
      const nested = readTree<FomNode>({...left.root, box: design, children: [band]})
      const rendered = readTree<DomNode>({
        ...right.root,
        box: page,
        children: [{...main, box: page, children: [content]}],
      })
      const paired = await Effect.runPromise(pair(nested, rendered))
      const anchors = paired.value.edges.filter(
        (edge) => edge.kind === 'fom-dom' && ['root', 'wrapper'].includes(edge.left.key),
      )
      expect(anchors.map((edge) => [edge.left.key, edge.right.key, edge.relation])).toEqual([
        ['root', 'main', 'equivalent'],
        ['wrapper', 'div', 'equivalent'],
      ])
    }
  })

  it('pairs a wide row by its icons and names their owners when the page omits the row', async () => {
    const footer = {x: 0, y: 0, w: 368, h: 160}
    const logo = {x: 0, y: 0, w: 147, h: 40}
    const word = {x: 26, y: 12, w: 119, h: 17}
    const row = {x: -0.001, y: 120, w: 128, h: 20}
    const icons = Array.from({length: 4}, (_, at) => ({x: 36 * at, y: 120, w: 20, h: 20}))
    const shapes = icons.map((icon, at) => ({
      ...fom(`icon${at}`, 'frame', [{...fom(`vector${at}`, 'vector'), box: icon}]),
      box: icon,
    }))
    const svgs = icons.map((icon, at) => ({
      ...dom(`svg${at}`, 'svg', [{...dom(`shape${at}`, 'path'), box: icon}]),
      box: icon,
    }))
    const paths = Array.from({length: 12}, (_, at) => ({
      ...dom(`path${at}`, 'path'),
      box: {...word, x: word.x + 10 * at, w: 9},
    }))
    const left = readTree({
      ...fom('footer', 'frame', [
        {...fom('logo', 'frame', [{...fom('word', 'vector'), box: word}]), box: logo},
        {...fom('row', 'frame', shapes), box: row},
      ]),
      box: footer,
    })
    const bar = {...dom('bar', 'div', svgs), box: {...row, w: footer.w}}
    const grouped = readTree({...dom('container', 'div', [bar]), box: footer})
    const target = {project: 'site', route: '/', design: {file: 'design', node: 'footer'}}
    const matched = await Effect.runPromise(pair(left, grouped))
    const seated = rowsOfMapping(matched.value, target).find((edge) => edge.leftKey === 'row')
    expect(seated?.rightKey).toBe('bar')
    const geometry = (key: string) =>
      seated?.ballots.find((ballot) => ballot.candidate.key === key)?.score.terms.geometry
    expect(geometry('bar')).toBeGreaterThan(geometry('svg1') ?? Infinity)

    const ungrouped = readTree({
      ...dom('container', 'div', [{...dom('svg', 'svg', [{...dom('g', 'g', paths), box: word}]), box: logo}, ...svgs]),
      box: footer,
    })
    const {value} = await Effect.runPromise(pair(left, ungrouped))
    const edges = rowsOfMapping(value, target)
    const orphan = (key: string) => edges.find((edge) => edge.state === 'orphan' && edge.leftKey === key)
    const iconsHeld = [
      {candidateKey: 'svg1', leftKey: 'icon1', reason: 'residue'},
      {candidateKey: 'svg2', leftKey: 'icon2', reason: 'residue'},
    ]
    const groupHeld = [{candidateKey: 'g', leftKey: 'logo', reason: 'carried'}]
    expect(orphan('row')?.reasonDetail?.contestedBy).toEqual(iconsHeld)
    expect(orphan('row')?.reasonDetail?.eccentricity).toBeGreaterThan(0)
    expect(orphan('word')?.reasonDetail?.contestedBy).toEqual(groupHeld)
    expect(orphan('word')?.ballots.some((ballot) => ballot.chosen)).toBe(false)
    const saved = mappingOfRows({edges, ballots: [], revision: value.revision, fingerprints: null})
    expect(saved.standings.map((entry) => entry.standing)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({state: 'orphan', why: 'contested', contestedBy: iconsHeld}),
        expect.objectContaining({state: 'orphan', why: 'contested', contestedBy: groupHeld}),
      ]),
    )
  })

  it('carries a design wrapper onto the page node its only child anchors, keeps carrying a descendant onto its ancestor pair, still refuses a container that holds more than that child, and refuses a partner sitting above the pair of its own parent', () => {
    const design = readTree(
      fom('card', 'frame', [
        fom('title', 'text'),
        fom('buttons', 'frame', [fom('label', 'text', [fom('glyph', 'vector')])]),
      ]),
    )
    const page = readTree(dom('body', 'div', [dom('button', 'button', [dom('icon', 'svg')])]))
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

    expect(carriable({node: {model: 'fom', key: 'buttons'}, partner: {model: 'dom', key: 'icon'}}).carried).toBe(
      'refused',
    )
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
