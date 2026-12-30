import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {existsSync, readFileSync} from 'node:fs'
import {composedPairing} from '../utils/pairing.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {
  CorpusDesignSchema,
  CorpusPageSchema,
  type CorpusScore,
  readDesignTree,
  readKinship,
  readPageRows,
  readPageTree,
  readTruth,
  scoreCorpus,
} from '../utils/design-corpus.js'

describe('the shipped pairing is scored against the design corpus', () => {
  const CORPUS = process.env.DESIGN_CORPUS ?? null

  const PAGES = [
    {page: 'chal1-figma', nodes: 'figma-tagged-nodes', baseline: 0.962},
    {page: 'chal1-figma-div', nodes: 'figma-tagged-nodes', baseline: 0.877},
    {page: 'chal1-figma2', nodes: 'figma2-nodes', baseline: 0.99},
    {page: 'chal1-figma3', nodes: 'figma3-tagged-nodes', baseline: 0.946},
    {page: 'chal1-figma4', nodes: 'figma4-tagged-nodes', baseline: 0.97},
    {page: 'tag2-figma4-3', nodes: 'figma4-tagged-nodes', baseline: 0.994},
    {page: 'tag2-figma4-3-div', nodes: 'figma4-tagged-nodes', baseline: 0.9},
    {page: 'tag2-figma5-2', nodes: 'figma5-tagged-nodes', baseline: 0.997},
    {page: 'tag2-figma5-2-div', nodes: 'figma5-tagged-nodes', baseline: 0.875},
  ]

  const ROWS = [
    {i: 0, parent: null, tag: 'main', truth: 'r', text: '', box: {x: 0, y: 0, w: 100, h: 100}, img: false},
    {i: 1, parent: 0, tag: 'h1', truth: 't', text: 'Title', box: {x: 0, y: 0, w: 80, h: 20}, img: false},
    {i: 2, parent: 0, tag: 'div', truth: null, text: '', box: {x: 0, y: 30, w: 80, h: 20}, img: true},
  ]

  const NODES = [
    {id: 'r', type: 'FRAME', name: 'root', within: null, box: {x: 0, y: 0, w: 100, h: 100}},
    {id: 't', type: 'TEXT', name: 'Title', within: 'r', box: {x: 0, y: 0, w: 80, h: 20}, text: 'Title'},
    {id: 'z', type: 'RECTANGLE', name: 'zero', within: 'r', box: {x: 0, y: 0, w: 0, h: 0}},
  ]

  const read = (name: string): unknown => JSON.parse(readFileSync(`${CORPUS}/${name}.json`, 'utf8'))

  const solve = async (one: (typeof PAGES)[number]): Promise<CorpusScore> => {
    const nodes = CorpusDesignSchema.parse(read(one.nodes)).nodes
    const rows = readPageRows(CorpusPageSchema.parse(read(`${one.page}-dom`)))
    const solved = await Effect.runPromise(
      Effect.gen(function* settle() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: readDesignTree(nodes),
          right: readPageTree(rows),
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing: composed.pairing,
          deadline: {ms: 600_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: one.page,
        })
      }),
    )
    const seats = new Map<string, string>()
    for (const edge of solved.value.edges)
      if (edge.kind === 'fom-dom' && !seats.has(edge.left.key)) seats.set(edge.left.key, edge.right.key)
    return scoreCorpus({nodes, rows, seats})
  }

  const whenCorpus = CORPUS !== null && existsSync(CORPUS) ? it : it.skip

  it('builds both trees from the corpus shapes, keeps only nodes with area, and reads kinship off the page tree', () => {
    const design = readDesignTree(NODES)
    const page = readPageTree(ROWS)

    expect(design.root.key).toBe('r')
    expect(design.root.kind).toBe('frame')
    expect(Object.keys(design.byKey).toSorted()).toEqual(['r', 't', 'z'])
    expect(design.byKey.t?.text?.content).toBe('Title')
    expect(design.byKey.t?.kind).toBe('text')

    expect(page.root.key).toBe('0')
    expect(page.root.children.map((child) => child.key)).toEqual(['1', '2'])
    expect(page.byKey['1']?.text).toBe('Title')
    expect(page.byKey['0']?.text, 'an element the dump records as empty states no text at all').toBeNull()
    expect(page.byKey['2']?.marks).toHaveLength(1)

    expect(readTruth(ROWS).get('r')).toBe('0')
    expect(readTruth(ROWS).get('t')).toBe('1')

    const parents = new Map([
      ['0', null],
      ['1', '0'],
      ['2', '0'],
    ])
    expect(readKinship({parents, seated: '0', truth: '1'})).toBe('ancestor')
    expect(readKinship({parents, seated: '1', truth: '0'})).toBe('descendant')
    expect(readKinship({parents, seated: '2', truth: '1'})).toBe('sibling')

    const scored = scoreCorpus({nodes: NODES, rows: ROWS, seats: new Map([['t', '0']])})
    expect(
      {nodes: scored.nodes, withTruth: scored.withTruth, wrong: scored.wrong, abstained: scored.abstained},
      'the zero-area node is out of the population, the root abstained and the text seated on its own ancestor',
    ).toEqual({nodes: 2, withTruth: 2, wrong: 1, abstained: 1})
    expect(scored.kinship).toEqual({ancestor: 1, descendant: 0, sibling: 0, unrelated: 0})
  })

  whenCorpus(
    'scores every page of the corpus and reports its rate beside the reproduced baseline',
    async () => {
      const table: Record<string, unknown> = {}
      for (const one of PAGES) {
        const scored = await solve(one)
        table[one.page] = {
          nodes: scored.nodes,
          withTruth: scored.withTruth,
          correct: scored.correct,
          wrong: scored.wrong,
          abstained: scored.abstained,
          pairedWithoutTruth: scored.pairedWithoutTruth,
          rate: Number(scored.rate.toFixed(3)),
          baseline: one.baseline,
          kinship: scored.kinship,
          seatedCarriesAnotherLabel: scored.seatedCarriesAnotherLabel,
          seatedIsUntagged: scored.seatedIsUntagged,
          agreesWithTheBoxBetterThanTheLabel: scored.agreesWithTheBoxBetterThanTheLabel,
        }
      }
      console.log(JSON.stringify(table, null, 1))
      expect(Object.keys(table)).toHaveLength(PAGES.length)
    },
    1_800_000,
  )
})
