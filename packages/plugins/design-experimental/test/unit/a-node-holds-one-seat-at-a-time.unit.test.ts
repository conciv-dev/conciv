import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Ref} from '../../src/model/ref.js'
import type {Tree} from '../../src/model/tree.js'
import {element, framed} from '../utils/nodes.js'
import {readPlaced} from '../../src/pairing/sides.js'
import type {AnyNode} from '../../src/model/nodes.js'
import type {Edge, Score} from '../../src/model/edge.js'
import {readNesting} from '../../src/pairing/wrappers.js'
import {assignmentSolver} from '../../src/pairing/solver.js'
import {MEASURED_BAND} from '../../src/pairing/tolerances.js'
import type {CostMatrix, Pairings} from '../../src/services/solver.js'
import {coverResidue, readCarriable} from '../../src/pairing/cover.js'
import {readDepth, readDiffers, readInverts, readLineage, sitsUnder} from '../../src/pairing/settled.js'

describe('a design node holds one seat at a time', () => {
  const ROOT = '3678:6020'
  const CONTENT = '3501:3644'
  const BODY = '/S0QHjA'
  const MAIN = '/S0QHjA/vQ8vtg'
  const root: Ref = {model: 'fom', key: ROOT}
  const content: Ref = {model: 'fom', key: CONTENT}
  const body: Ref = {model: 'dom', key: BODY}
  const main: Ref = {model: 'dom', key: MAIN}
  const stated = {x: 0, y: 0, w: 375, h: 444}
  const drawn = {x: 0, y: 0, w: 375, h: 446}
  const score = (total: number): Score => ({total, terms: {}})

  const readTree = <N extends AnyNode & {readonly key: string; readonly children: readonly N[]}>(top: N): Tree<N> => {
    const byKey: Record<string, N> = {}
    const walk = (node: N) => {
      byKey[node.key] = node
      for (const child of node.children) walk(child)
    }
    walk(top)
    return {root: top, byKey}
  }

  const design = readTree(
    framed({
      key: ROOT,
      kind: 'frame',
      box: stated,
      text: null,
      children: [framed({key: CONTENT, kind: 'frame', box: stated, text: null, children: []})],
    }),
  )
  const page = readTree(
    element({
      key: BODY,
      tag: 'body',
      box: drawn,
      text: null,
      children: [element({key: MAIN, tag: 'main', box: drawn, text: null, children: []})],
    }),
  )
  const lineage = {left: readLineage(design), right: readLineage(page)}
  const depthOfDesign = readDepth(lineage.left)
  const wrapping = readNesting({side: readPlaced(design), lineage: lineage.left})

  const totals: Readonly<Record<string, number>> = {
    [`${ROOT}|${BODY}`]: 3.7529,
    [`${ROOT}|${MAIN}`]: 3.7046,
    [`${CONTENT}|${BODY}`]: 3.7768,
    [`${CONTENT}|${MAIN}`]: 3.7652,
  }
  const refuse = (node: Ref) => (node.model === 'fom' ? 3.6 : 0.9)
  const costsOffering = (offered: (node: Ref) => readonly Ref[]): CostMatrix => ({
    left: [root, content],
    right: [body, main],
    of: offered,
    at: (one, other) => score(totals[`${one.key}|${other.key}`] ?? 0),
    differs: readDiffers(lineage.right),
  })
  const stage = (solved: Pairings, costs: CostMatrix) => ({
    solved,
    costs,
    refuse,
    carriable: (also: readonly Edge[]) =>
      readCarriable({edges: also, lineage, wrapping, inverts: readInverts({...lineage, edges: also})}),
    under: (node: Ref) => depthOfDesign(node.key),
    encloses: (over: Ref, node: Ref) => sitsUnder({lineage: lineage.left, key: node.key, over: over.key}),
    above: (over: Ref, node: Ref) => sitsUnder({lineage: lineage.right, key: node.key, over: over.key}),
    band: MEASURED_BAND,
  })
  const cover = async (costs: CostMatrix, asked: 'deepest first' | 'in the order refused' = 'deepest first') => {
    const {value: solved} = await Effect.runPromise(assignmentSolver({costs, refuse, deadline: {ms: 30_000}}))
    expect(solved.edges, 'both nodes cost more to seat than to refuse, so the residue is what seats them').toEqual([])
    const built = stage(solved, costs)
    return coverResidue(asked === 'deepest first' ? built : {...built, under: undefined})
  }

  const bothOffered = costsOffering((node) => (node.model === 'fom' ? [body, main] : [root, content]))

  it('leaves the element its own child outbids it for to the frame root, and takes the one under it', async () => {
    const covered = await cover(bothOffered)

    expect(
      covered.edges.map((edge) => [edge.left.key, edge.right.key, edge.cover?.level ?? null]),
      'two-factor /two-factor revision 1127, mobile frame. The design states 375x444 for the frame root and for ' +
        'main-content alike, and the page draws body and main both 375x446, so only the nesting tells the two ' +
        'pairs apart: both design nodes score body over main, 3.7768 against 3.7652 for 3501:3644 and 3.7529 ' +
        'against 3.7046 for 3678:6020. Taking the best pair first gave main-content the body (0.0239 over its own ' +
        'parent), left the frame root nothing under body it could take without sitting below its own child, and ' +
        'the cover then carried main onto main-content at level 1. One design node held two matched seats, the ' +
        'reading took the level-0 one, and the check read oklch(1 0 0) off body for a main-content that renders ' +
        '#030712, a paint departure charged to the page at every revision from 1127 on.',
    ).toEqual([
      [CONTENT, MAIN, null],
      [ROOT, BODY, null],
    ])
    expect(covered.refused).toEqual([])
  })

  it('gives the frame root that element whichever of the two the residue asks about first', async () => {
    const covered = await cover(bothOffered, 'in the order refused')

    expect(
      covered.edges.map((edge) => [edge.left.key, edge.right.key]),
      'asked shallowest first the frame root finds its own child the better bid for body and takes nothing that ' +
        'round, so the seating must not depend on the order the refusals are read in',
    ).toEqual([
      [CONTENT, MAIN],
      [ROOT, BODY],
    ])
    expect(covered.refused).toEqual([])
  })

  it('keeps the element on the child when the child has nothing under it to step onto', async () => {
    const covered = await cover(
      costsOffering((node) => {
        if (node.key === CONTENT) return [body]
        return node.model === 'fom' ? [body, main] : [root, content]
      }),
    )

    expect(
      covered.edges.map((edge) => [edge.left.key, edge.right.key, edge.cover?.level ?? null]),
      'a node steps down only onto a page object it was offered: with body its only candidate, main-content keeps ' +
        'the seat it outbid the frame root for rather than losing it and taking none, and the cover carries main ' +
        'under that seat, which is the cover doing its work and not the defect this rule closes',
    ).toEqual([
      [CONTENT, BODY, 0],
      [CONTENT, MAIN, 1],
    ])
    expect(
      covered.refused.map((refusal) => [refusal.node.key, refusal.why]),
      'and the frame root is refused, because every element under body would seat it below its own child',
    ).toEqual([[ROOT, 'priced-out']])
  })
})
