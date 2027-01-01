// @vitest-environment happy-dom
import {Effect} from 'effect'
import {parseSync} from 'oxc-parser'
import {describe, expect, it} from 'vitest'
import type {Edge} from '../../src/model/edge.js'
import type {Tree} from '../../src/model/tree.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'
import type {AnyNode} from '../../src/model/nodes.js'
import {stampEdges} from '../../src/identity/trees.js'
import {readDeclared} from '../../src/tools/declared.js'
import {readStamps} from '../../src/page/stamp-reader.js'
import {declaredSeeds} from '../../src/pairing/declared.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {fomsByOpening, planFoms} from '../../src/identity/fom-sites.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {edgeStanding, type Mapping, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import {
  insertAt,
  listReading,
  parseOpenings,
  rowReads,
  stampedCode,
  stampFom,
  stampKey,
} from '../../src/identity/stamp-machine.js'

describe('a list carries an id per row, not one per opening', () => {
  const ROWS: readonly string[] = ['Alpha', 'Beta', 'Gamma']

  const FRAME = {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: 'faqs'}

  const LIST = '3678:1'

  const ROW_SITE = 'faqs.tsx:4:7'

  const LIST_SITE = 'faqs.tsx:2:3'

  const SCORED = 0.99

  const readDesign = (row: string): string => `3678:10${String(ROWS.indexOf(row))}`

  const rowKey = (row: string): string => `/listKey/rowKey@${row}`

  const AUTHORED = `export const Faqs = ({rows}) => (
  <ul>
    {rows.map((row) => (
      <li key={row.q}>{row.q}</li>
    ))}
  </ul>
)
`

  const tagged = (input: {
    readonly tag: string
    readonly key: string
    readonly site: string
    readonly list?: string
    readonly fom?: string
    readonly words?: string
  }): HTMLElement => {
    const made = document.createElement(input.tag)
    made.setAttribute('data-conciv-key', input.key)
    made.setAttribute('data-conciv-site', input.site)
    if (input.list !== undefined) made.setAttribute('data-conciv-list', input.list)
    if (input.fom !== undefined) made.setAttribute('data-conciv-fom', input.fom)
    if (input.words !== undefined) made.textContent = input.words
    return made
  }

  const served = (input: {readonly declared: boolean}): HTMLElement => {
    const root = tagged({tag: 'ul', key: 'listKey', site: LIST_SITE})
    for (const row of ROWS)
      root.append(
        tagged({
          tag: 'li',
          key: 'rowKey',
          site: ROW_SITE,
          list: row,
          fom: input.declared ? readDesign(row) : undefined,
          words: row,
        }),
      )
    return root
  }

  const solved = (input: {readonly design: string; readonly node: string}): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: input.design},
    right: {model: 'dom', key: input.node},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: SCORED,
    margin: 0.7,
    moved: null,
  })

  const standing = (edge: Edge): StandingEntry => ({
    at: edgeStanding(edge),
    standing: {state: 'matched', edge, runs: 2},
  })

  const pairs = (): readonly Edge[] => [
    solved({design: LIST, node: '/listKey'}),
    ...ROWS.map((row) => solved({design: readDesign(row), node: rowKey(row)})),
  ]

  const settled = (): Mapping =>
    reviveMapping({
      edges: [...pairs(), ...stampEdges(readStamps({root: served({declared: false})}).stamps)],
      standings: pairs().map(standing),
      revision: 'r1',
      fingerprints: null,
    })

  const readTree = <N extends AnyNode & {readonly key: string; readonly children: readonly N[]}>(top: N): Tree<N> => {
    const byKey: Record<string, N> = {}
    const walk = (node: N) => {
      byKey[node.key] = node
      for (const child of node.children) walk(child)
    }
    walk(top)
    return {root: top, byKey}
  }

  const readBox = (row: string) => ({x: 0, y: ROWS.indexOf(row) * 40, w: 300, h: 40})

  const design = readTree(
    framed({
      key: LIST,
      kind: 'frame',
      box: {x: 0, y: 0, w: 300, h: 120},
      text: null,
      children: ROWS.map((row) =>
        framed({key: readDesign(row), kind: 'text', box: readBox(row), text: row, children: []}),
      ),
    }),
  )

  const page = readTree(
    element({
      key: '/listKey',
      tag: 'ul',
      box: {x: 0, y: 0, w: 300, h: 120},
      text: null,
      children: ROWS.map((row) => element({key: rowKey(row), tag: 'li', box: readBox(row), text: row, children: []})),
    }),
  )

  const seat = (claims: readonly {readonly node: string; readonly fom: string}[]) =>
    Effect.runPromise(
      Effect.gen(function* settle() {
        const composed = yield* composedPairing()
        const answer = yield* runPairing({
          kind: 'fom-dom',
          left: design,
          right: page,
          seeds: declaredSeeds({claims, design, page}),
          previous: null,
          explained: null,
          carried: null,
          pairing: composed.pairing,
          deadline: {ms: 60_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: 'a-list-carries-an-id-per-row',
        })
        return Object.fromEntries(
          answer.value.edges
            .filter((edge) => edge.kind === 'fom-dom' && edge.left.key !== LIST)
            .map((edge) => [edge.left.key, {node: edge.right.key, by: edge.reason.by}]),
        )
      }),
    )

  it('tells the rows of one opening apart, plans an id for each, writes them as the row key the author wrote, and seats each on its own row', async () => {
    const read = readStamps({root: served({declared: false})})

    expect(
      read.stamps.map((stamp) => stamp.node),
      'the page keys a row by the key prop the author already wrote, so the three rows of one opening are three nodes',
    ).toEqual(['/listKey', ...ROWS.map((row) => rowKey(row))])

    const mapping = settled()
    const plan = planFoms([mapping])

    expect(
      [...plan.planned],
      'the plan is keyed one level below the opening: a row of a list, and the lone element of a place that renders one',
    ).toEqual([
      ['listKey', {opening: 'listKey', list: null, node: LIST}],
      ...ROWS.map((row) => [`rowKey@${row}`, {opening: 'rowKey', list: row, node: readDesign(row)}]),
    ])

    expect(
      plan.refused,
      'nothing is refused as a shared place any more, because the rows of the shared place are told apart',
    ).toEqual([])

    const {program} = parseSync('faqs.tsx', AUTHORED, {sourceType: 'module', lang: 'tsx'})
    const openings = parseOpenings(program)
    const rows = rowReads({program, nodes: openings, code: AUTHORED})
    const foms = fomsByOpening([mapping])
    const keys: readonly string[] = ['listKey', 'rowKey']
    const stamps = openings.map((node, index) => {
      const key = keys[index] ?? ''
      return {
        at: insertAt(node),
        key: stampKey(node, key),
        site: index === 0 ? LIST_SITE : ROW_SITE,
        list: listReading(node, AUTHORED),
        fom: stampFom({node, row: rows[index] ?? null, planned: foms.get(key) ?? null}),
      }
    })
    const written = stampedCode(AUTHORED, stamps)

    expect(
      written,
      'the one opening carries one id for every row of it, read back by the same key the author keyed the row on',
    ).toContain('data-conciv-fom={({"Alpha":"3678:100","Beta":"3678:101","Gamma":"3678:102"})[`${row.q}`]}')

    expect(
      parseSync('faqs.tsx', written, {sourceType: 'module', lang: 'tsx'}).errors,
      'what it wrote is the module it serves, so it parses',
    ).toEqual([])

    const claimed = readStamps({root: served({declared: true})})

    expect(
      claimed.claims,
      'the served page states one claim per row rather than one for the opening they share',
    ).toEqual(ROWS.map((row) => ({node: rowKey(row), fom: readDesign(row)})))

    expect(
      await seat(claimed.claims),
      'each design node is seated on the row that declared it, and each seat says the page declared it',
    ).toEqual(Object.fromEntries(ROWS.map((row) => [readDesign(row), {node: rowKey(row), by: 'declared'}])))

    const stale = readDeclared({
      claims: [{node: rowKey('Gamma'), fom: readDesign('Alpha')}],
      frames: [{design: FRAME, tree: design, mapping, planned: plan.planned, refused: plan.refused}],
      stamps: read.stamps,
    })

    expect(
      stale,
      'a row id left behind by a reorder is reported as the claim it was, beside the pair the solve preferred',
    ).toEqual([
      {
        says: 'contradicted',
        frame: FRAME,
        design: readDesign('Alpha'),
        node: rowKey('Gamma'),
        paired: readDesign('Gamma'),
        elsewhere: rowKey('Alpha'),
        reason: expect.any(String),
      },
    ])
  })
})
