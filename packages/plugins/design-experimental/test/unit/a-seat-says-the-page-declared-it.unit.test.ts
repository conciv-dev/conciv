// @vitest-environment happy-dom
import {Effect} from 'effect'
import {parseSync} from 'oxc-parser'
import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import type {Seed} from '../../src/model/seed.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'
import type {AnyNode} from '../../src/model/nodes.js'
import {readStamps} from '../../src/page/stamp-reader.js'
import {declaredSeeds} from '../../src/pairing/declared.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {parseOpenings, rowReads, stampFom} from '../../src/identity/stamp-machine.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a seat the page declared says so, and a declaration it cannot support says nothing', () => {
  const ROOT = '3678:1'

  const CARD = '3678:5000'

  const PLAN = '3678:5025'

  const MAIN = '/mainKey'

  const CARD_ELEMENT = '/mainKey/cardKey'

  const DECLARED = '/mainKey/declaredKey'

  const RIVAL = '/mainKey/rivalKey'

  const AUTHORED = `export const Plans = () => (
  <main>
    <div />
    <p data-conciv-fom="${PLAN}">Growth</p>
    <p>Starter</p>
  </main>
)
`

  const tagged = (input: {
    readonly tag: string
    readonly key: string
    readonly site: string
    readonly fom?: string
    readonly words?: string
  }): HTMLElement => {
    const made = document.createElement(input.tag)
    made.setAttribute('data-conciv-key', input.key)
    made.setAttribute('data-conciv-site', input.site)
    if (input.fom !== undefined) made.setAttribute('data-conciv-fom', input.fom)
    if (input.words !== undefined) made.textContent = input.words
    return made
  }

  const served = (): HTMLElement => {
    const root = tagged({tag: 'main', key: 'mainKey', site: 'plans.tsx:2:3'})
    root.append(
      tagged({tag: 'div', key: 'cardKey', site: 'plans.tsx:3:5'}),
      tagged({tag: 'p', key: 'declaredKey', site: 'plans.tsx:4:5', fom: PLAN, words: 'Growth'}),
      tagged({tag: 'p', key: 'rivalKey', site: 'plans.tsx:5:5', words: 'Starter'}),
    )
    return root
  }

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
      box: {x: 0, y: 0, w: 320, h: 200},
      text: null,
      children: [
        framed({key: CARD, kind: 'frame', box: {x: 0, y: 0, w: 320, h: 60}, text: null, children: []}),
        framed({key: PLAN, kind: 'text', box: {x: 0, y: 80, w: 100, h: 40}, text: 'Growth', children: []}),
      ],
    }),
  )

  const page = readTree(
    element({
      key: MAIN,
      tag: 'main',
      box: {x: 0, y: 0, w: 320, h: 200},
      text: null,
      children: [
        element({key: CARD_ELEMENT, tag: 'div', box: {x: 0, y: 0, w: 320, h: 60}, text: null, children: []}),
        element({key: DECLARED, tag: 'p', box: {x: 0, y: 80, w: 100, h: 40}, text: 'Growth', children: []}),
        element({key: RIVAL, tag: 'p', box: {x: 200, y: 140, w: 100, h: 40}, text: 'Starter', children: []}),
      ],
    }),
  )

  const seat = (seeds: readonly Seed[]) =>
    Effect.runPromise(
      Effect.gen(function* settle() {
        const composed = yield* composedPairing()
        const answer = yield* runPairing({
          kind: 'fom-dom',
          left: design,
          right: page,
          seeds,
          previous: null,
          explained: null,
          carried: null,
          pairing: composed.pairing,
          deadline: {ms: 60_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: 'a-seat-says-the-page-declared-it',
        })
        const taken = answer.value.edges.find((edge) => edge.left.key === PLAN)
        return taken === undefined
          ? null
          : {
              element: taken.right.key,
              by: taken.reason.by,
              ballots: 'ballots' in taken.reason ? (taken.reason.ballots?.length ?? 0) : 0,
              relation: taken.relation,
            }
      }),
    )

  it('keeps the id the author wrote, reads it back off the page, and names it as the reason for the seat', async () => {
    const {program} = parseSync('plans.tsx', AUTHORED, {sourceType: 'module', lang: 'tsx'})
    const openings = parseOpenings(program)
    const rows = rowReads({program, nodes: openings, code: AUTHORED})

    expect(
      openings.map((node, index) => stampFom({node, row: rows[index] ?? null, planned: null}).kind),
      'the stamp pass writes no claim of its own here, and leaves the one the author wrote alone',
    ).toEqual(['declined', 'declined', 'kept', 'declined'])

    const read = readStamps({root: served()})

    expect(read.claims, 'the element that carries the attribute is the one claim the page states').toEqual([
      {node: DECLARED, fom: PLAN},
    ])

    const seeds = declaredSeeds({claims: read.claims, design, page})

    expect(seeds, 'a claim becomes a seed of no weight, which buys candidacy and nothing else').toEqual([
      {left: {model: 'fom', key: PLAN}, right: {model: 'dom', key: DECLARED}, weight: 0, why: {by: 'declared'}},
    ])

    expect(
      await seat(seeds),
      'the seat the page declared is taken, says it was declared, and keeps the ballots it was scored on',
    ).toEqual({element: DECLARED, by: 'declared', ballots: 4, relation: 'equivalent'})

    expect(
      await seat([]),
      'the same pair is seated without the claim, so the declaration is what the answer records and not what wins',
    ).toEqual({element: DECLARED, by: 'vote', ballots: 4, relation: 'equivalent'})

    expect(
      await seat(declaredSeeds({claims: [{node: RIVAL, fom: PLAN}], design, page})),
      'a claim the evidence does not support moves no seat and leaves no mark on the one the solve made',
    ).toEqual({element: DECLARED, by: 'vote', ballots: 4, relation: 'equivalent'})
  })
})
