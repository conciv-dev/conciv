import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {existsSync, readFileSync} from 'node:fs'
import {composedPairing} from '../utils/pairing.js'
import {anchorsItsPair} from '../../src/model/edge.js'
import {edgeStanding} from '../../src/model/mapping.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {
  CorpusDesignSchema,
  CorpusPageSchema,
  type CorpusScore,
  type CorpusSeating,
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
    {
      page: 'chal1-figma',
      nodes: 'figma-tagged-nodes',
      baseline: 0.962,
      labels: 133,
      seatsAtLeast: 125,
      misseatsAtMost: 3,
    },
    {
      page: 'chal1-figma-div',
      nodes: 'figma-tagged-nodes',
      baseline: 0.877,
      labels: 130,
      seatsAtLeast: 112,
      misseatsAtMost: 14,
    },
    {page: 'chal1-figma2', nodes: 'figma2-nodes', baseline: 0.99, labels: 98, seatsAtLeast: 97, misseatsAtMost: 0},
    {
      page: 'chal1-figma3',
      nodes: 'figma3-tagged-nodes',
      baseline: 0.946,
      labels: 37,
      seatsAtLeast: 36,
      misseatsAtMost: 0,
    },
    {
      page: 'chal1-figma4',
      nodes: 'figma4-tagged-nodes',
      baseline: 0.97,
      labels: 396,
      seatsAtLeast: 382,
      misseatsAtMost: 1,
    },
    {
      page: 'tag2-figma4-3',
      nodes: 'figma4-tagged-nodes',
      baseline: 0.994,
      labels: 530,
      seatsAtLeast: 468,
      misseatsAtMost: 0,
    },
    {
      page: 'tag2-figma4-3-div',
      nodes: 'figma4-tagged-nodes',
      baseline: 0.9,
      labels: 471,
      seatsAtLeast: 401,
      misseatsAtMost: 22,
    },
    {
      page: 'tag2-figma5-2',
      nodes: 'figma5-tagged-nodes',
      baseline: 0.997,
      labels: 296,
      seatsAtLeast: 290,
      misseatsAtMost: 0,
    },
    {
      page: 'tag2-figma5-2-div',
      nodes: 'figma5-tagged-nodes',
      baseline: 0.875,
      labels: 280,
      seatsAtLeast: 242,
      misseatsAtMost: 32,
    },
    {page: 'home-panel', nodes: 'home-nodes', baseline: 0.875, labels: 48, seatsAtLeast: 44, misseatsAtMost: 1},
    {
      page: 'article-desktop',
      nodes: 'article-desktop-nodes',
      baseline: 0.802,
      labels: 96,
      seatsAtLeast: 77,
      misseatsAtMost: 5,
    },
    {
      page: 'blog-listing',
      nodes: 'blog-listing-nodes',
      baseline: 0.927,
      labels: 55,
      seatsAtLeast: 51,
      misseatsAtMost: 1,
    },
    {
      page: 'travel-testimonials',
      nodes: 'travel-testimonials-nodes',
      baseline: 0.732,
      labels: 41,
      seatsAtLeast: 32,
      misseatsAtMost: 4,
    },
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
    const seats = new Map<string, CorpusSeating>()
    for (const edge of solved.value.edges)
      if (edge.kind === 'fom-dom' && anchorsItsPair(edge)) {
        expect(seats.has(edge.left.key), `${one.page} anchors ${edge.left.key} on a second element`).toBe(false)
        const standing = solved.value.at(edgeStanding(edge))
        if (standing === null) throw new Error(`${one.page} states no standing for the seat of ${edge.left.key}`)
        seats.set(edge.left.key, {element: edge.right.key, standing: standing.state})
      }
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

    const scored = scoreCorpus({
      nodes: NODES,
      rows: ROWS,
      seats: new Map<string, CorpusSeating>([['t', {element: '0', standing: 'matched'}]]),
    })
    expect(
      {nodes: scored.nodes, withTruth: scored.withTruth, wrong: scored.wrong, abstained: scored.abstained},
      'the zero-area node is out of the population, the root abstained and the text seated on its own ancestor',
    ).toEqual({nodes: 2, withTruth: 2, wrong: 1, abstained: 1})
    expect(scored.kinship).toEqual({ancestor: 1, descendant: 0, sibling: 0, unrelated: 0})
  })

  it('counts a doubted seat apart from a committed one, and still calls a committed misseat wrong', () => {
    const doubted = scoreCorpus({
      nodes: NODES,
      rows: ROWS,
      seats: new Map<string, CorpusSeating>([['t', {element: '1', standing: 'tentative'}]]),
    })
    expect(
      {
        correct: doubted.correct,
        wrong: doubted.wrong,
        doubted: doubted.doubted,
        doubtedAgreesWithTheLabel: doubted.doubtedAgreesWithTheLabel,
        abstained: doubted.abstained,
        rate: doubted.rate,
      },
      'a pairing that tells the caller not to rely on this seat has committed nothing about it',
    ).toEqual({correct: 0, wrong: 0, doubted: 1, doubtedAgreesWithTheLabel: 1, abstained: 1, rate: 0})

    const committed = scoreCorpus({
      nodes: NODES,
      rows: ROWS,
      seats: new Map<string, CorpusSeating>([['t', {element: '0', standing: 'matched'}]]),
    })
    expect(
      {correct: committed.correct, wrong: committed.wrong, doubted: committed.doubted},
      'a seat the pairing settled on the wrong element is a misseat a reader would act on',
    ).toEqual({correct: 0, wrong: 1, doubted: 0})
    expect(committed.kinship).toEqual({ancestor: 1, descendant: 0, sibling: 0, unrelated: 0})
  })

  whenCorpus(
    'scores every page of the corpus and reports its rate beside the reproduced baseline',
    async () => {
      const table: Record<string, unknown> = {}
      const scores = new Map<string, CorpusScore>()
      for (const one of PAGES) {
        const scored = await solve(one)
        scores.set(one.page, scored)
        table[one.page] = {
          nodes: scored.nodes,
          withTruth: scored.withTruth,
          correct: scored.correct,
          wrong: scored.wrong,
          doubted: scored.doubted,
          doubtedAgreesWithTheLabel: scored.doubtedAgreesWithTheLabel,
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

      for (const one of PAGES) {
        const scored = scores.get(one.page)
        expect(scored?.withTruth, `${one.page} no longer holds the labels its reference rate was measured over`).toBe(
          one.labels,
        )
        expect(
          scored?.correct,
          `${one.page} seats fewer labels than the run that recorded this floor`,
        ).toBeGreaterThanOrEqual(one.seatsAtLeast)
        expect(
          scored?.wrong,
          `${one.page} misseats more labels than the run that recorded this ceiling`,
        ).toBeLessThanOrEqual(one.misseatsAtMost)
      }
    },
    1_800_000,
  )
})
