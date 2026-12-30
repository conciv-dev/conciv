import {describe, expect, it} from 'vitest'
import type {Edge} from '../../src/model/edge.js'
import type {Tree} from '../../src/model/tree.js'
import type {DomNode} from '../../src/model/nodes.js'
import {readPlaced} from '../../src/pairing/sides.js'
import {reviveMapping} from '../../src/model/mapping.js'
import {readLineage} from '../../src/pairing/settled.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {
  explainedAt,
  explainedWrappers,
  keepExplained,
  parentCredit,
  readNesting,
  readWrapped,
  wrapperKind,
} from '../../src/pairing/wrappers.js'

describe('what an inserted wrapper costs', () => {
  const BOX = {x: 0, y: 0, w: 10, h: 10}

  const element = (key: string, text: string | null, children: readonly DomNode[]): DomNode => ({
    key,
    fingerprint: null,
    tag: text === null ? 'div' : 'span',
    box: BOX,
    text,
    textBoxes: null,
    rendered: text,
    marks: [],
    role: null,
    label: null,
    children,
  })

  const indexed = (root: DomNode): Tree<DomNode> => {
    const byKey: Record<string, DomNode> = {}
    const walk = (node: DomNode) => {
      byKey[node.key] = node
      for (const child of node.children) walk(child)
    }
    walk(root)
    return {root, byKey}
  }

  const COVERED = ['k1', 'k2', 'k3', 'k4', 'k5']

  const buildNesting = (root: DomNode) => {
    const tree = indexed(root)
    return readNesting({side: readPlaced(tree), lineage: readLineage(tree)})
  }

  const NO_CLAIMS: ReadonlySet<string> = new Set()

  const NOTHING_EXPLAINED: ReadonlySet<string> = new Set()

  it('charges one wrapper once over the children it covers, charges a deeper level less, refuses a container that carries its own content, and charges nothing for a wrapper it already explained', () => {
    const leaves = COVERED.map((key) => element(key, 'one', []))
    const oneLevel = buildNesting(element('c0', null, [element('w1', null, leaves)]))
    const wrapped = readWrapped({nesting: oneLevel, from: 'k1', upTo: 'c0', claimed: NO_CLAIMS})

    expect(wrapped).toEqual({keys: ['w1'], covers: COVERED.length})

    const credit = (input: {
      readonly nesting: ReturnType<typeof buildNesting>
      readonly from: string
      readonly claimed?: ReadonlySet<string>
      readonly explained?: ReadonlySet<string>
    }) =>
      parentCredit({
        nesting: input.nesting,
        from: input.from,
        upTo: 'c0',
        claimed: input.claimed ?? NO_CLAIMS,
        explained: input.explained ?? NOTHING_EXPLAINED,
        rules: MEASURED_TOLERANCES,
      })

    const {openCost, extendCost} = MEASURED_TOLERANCES.wrapper
    const charged = COVERED.map((key) => 1 - credit({nesting: oneLevel, from: key}))

    expect(charged.reduce((total, one) => total + one, 0)).toBeCloseTo(openCost)
    expect(credit({nesting: oneLevel, from: 'k1'})).toBeCloseTo(1 - openCost / COVERED.length)

    const direct = buildNesting(element('c0', null, leaves))

    expect(credit({nesting: direct, from: 'k1'})).toBe(1)

    const twoLevels = buildNesting(element('c0', null, [element('w1', null, [element('w2', null, leaves)])]))

    expect(readWrapped({nesting: twoLevels, from: 'k1', upTo: 'c0', claimed: NO_CLAIMS})).toEqual({
      keys: ['w2', 'w1'],
      covers: COVERED.length,
    })
    expect(credit({nesting: twoLevels, from: 'k1'})).toBeCloseTo(1 - (openCost + extendCost) / COVERED.length)

    const carrying = buildNesting(element('c0', null, [element('w1', 'a label', leaves)]))

    expect(readWrapped({nesting: carrying, from: 'k1', upTo: 'c0', claimed: NO_CLAIMS})).toBeNull()
    expect(credit({nesting: carrying, from: 'k1'})).toBe(0)
    expect(credit({nesting: oneLevel, from: 'k1', claimed: new Set(['w1'])})).toBe(0)
    expect(credit({nesting: oneLevel, from: 'k1', explained: new Set([explainedAt('w1', 'c0')])})).toBe(1)
    expect(credit({nesting: twoLevels, from: 'k1', explained: new Set([explainedAt('w1', 'c0')])})).toBeCloseTo(
      1 - openCost / COVERED.length,
    )

    const paired: readonly Edge[] = [
      {
        kind: 'fom-dom',
        left: {model: 'fom', key: 'Card'},
        right: {model: 'dom', key: 'c0'},
        relation: 'equivalent',
        reason: {by: 'declared'},
        confidence: 1,
        margin: 1,
        moved: null,
      },
      ...COVERED.map((key, at): Edge => ({
        kind: 'fom-dom',
        left: {model: 'fom', key: `Item${String(at)}`},
        right: {model: 'dom', key},
        relation: 'equivalent',
        reason: {by: 'declared'},
        confidence: 1,
        margin: 1,
        moved: null,
      })),
    ]
    const wrappers = explainedWrappers({
      kind: 'fom-dom',
      edges: paired,
      above: new Map(COVERED.map((unused, at) => [`Item${String(at)}`, 'Card'])),
      nesting: oneLevel,
    })

    expect(wrapperKind('fom-dom')).toBe('dom-dom')
    expect(wrapperKind('dom-cssom')).toBeNull()
    expect(wrappers).toHaveLength(1)
    expect(wrappers[0]?.kind).toBe('dom-dom')
    expect(wrappers[0]?.left).toEqual({model: 'dom', key: 'w1'})
    expect(wrappers[0]?.right).toEqual({model: 'dom', key: 'c0'})
    expect(wrappers[0]?.relation).toBe('part-of')
    expect(wrappers[0]?.reason).toEqual({by: 'declared'})

    const solved = reviveMapping({edges: paired, standings: [], revision: 'r1', fingerprints: null})
    const first = keepExplained({mapping: solved, wrappers, explained: null})
    const again = keepExplained({mapping: solved, wrappers, explained: first})
    const readWrapperStanding = (mapping: ReturnType<typeof keepExplained>) =>
      mapping.at({kind: 'dom-dom', left: {model: 'dom', key: 'w1'}, right: {model: 'dom', key: 'c0'}})

    expect(first.edges).toHaveLength(paired.length + wrappers.length)
    expect(readWrapperStanding(first)).toEqual({state: 'matched', edge: wrappers[0], runs: 1})
    expect(readWrapperStanding(again)).toEqual({state: 'matched', edge: wrappers[0], runs: 2})
    expect(explainedWrappers({kind: 'fom-dom', edges: paired, above: new Map(), nesting: oneLevel})).toEqual([])

    const carried = keepExplained({mapping: first, wrappers, explained: first})

    expect(
      carried.standings.filter((entry) => entry.at.kind === 'dom-dom'),
      'a mapping that already stands where this wrapper stands keeps one standing there, because the store keeps one row per standing and refuses two',
    ).toHaveLength(wrappers.length)
    expect(carried.edges, 'and holds the wrapper edge once beside the pairs it was read from').toHaveLength(
      paired.length + wrappers.length,
    )
    expect(readWrapperStanding(carried), 'with the run it has now been explained in').toEqual({
      state: 'matched',
      edge: wrappers[0],
      runs: 2,
    })
  })
})
