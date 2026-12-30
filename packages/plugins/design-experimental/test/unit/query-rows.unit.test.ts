import {Effect, Result} from 'effect'
import {describe, expect, it} from 'vitest'
import {TokenRowSchema} from '../../src/tools/tokens.js'
import {Cel, celLayer, sift} from '../../src/store/cel.js'
import {
  AssetFactsSchema,
  BallotFactsSchema,
  NOTHING_UNEVALUABLE,
  ObservationFactsSchema,
  type Order,
  ordered,
  paged,
  StoredRowSchemas,
  StoredRunSchema,
} from '../../src/model/row.js'

describe('a predicate the query could not evaluate against a row', () => {
  const sifting = <Row extends Readonly<Record<string, unknown>>>(input: {
    readonly from: keyof typeof StoredRowSchemas
    readonly where: string
    readonly rows: readonly Row[]
  }) =>
    Effect.result(
      Effect.gen(function* () {
        const cel = yield* Cel
        const program = yield* cel.compile(
          {part: 'where', from: input.from, schema: StoredRowSchemas[input.from]},
          input.where,
        )
        return yield* sift({cel, program, rows: input.rows})
      }).pipe(Effect.provide(celLayer)),
    )

  const ballot = (input: {readonly candidateKey: string; readonly terms: Readonly<Record<string, number>>}) =>
    BallotFactsSchema.parse({
      seq: 1,
      revision: 'r1',
      at: 1000,
      kind: 'fom-dom',
      leftKey: '1:2',
      candidateKey: input.candidateKey,
      score: 0.9,
      terms: input.terms,
      chosen: true,
    })

  const asset = (input: {readonly seq: number; readonly scale: number | null}) =>
    AssetFactsSchema.parse({
      seq: input.seq,
      digest: `d${String(input.seq)}`,
      role: 'page',
      producer: 'unknown',
      revision: 'r1',
      region: null,
      picturedNode: null,
      file: null,
      node: null,
      render: null,
      scale: input.scale,
      width: 100,
      height: 50,
      bytes: 2048,
      reclaimed: null,
      at: 1000,
    })

  it('rejects unknown columns, skips missing values and reports evaluation failures', async () => {
    const ballots = [
      ballot({candidateKey: 'a', terms: {weight: 2}}),
      ballot({candidateKey: 'b', terms: {weight: 0}}),
      ballot({candidateKey: 'c', terms: {shape: 1}}),
    ]

    const where = 'fomKey == "3091:5851" || fomKey == "I3091:5849;2743:1617"'
    for (const rows of [ballots, []]) {
      const unknown = await Effect.runPromise(sifting({from: 'ballots', where, rows}))
      expect(unknown).toMatchObject({
        failure: {message: expect.stringMatching(/unknown column "fomKey" in where for ballots.*leftKey/)},
      })
    }

    const known = await Effect.runPromise(
      sifting({from: 'ballots', where: 'leftKey == "1:2" && terms.exists(k, k == "shape")', rows: ballots}),
    )
    expect(Result.getOrThrow(known).kept.map((row) => row.candidateKey)).toEqual(['c'])

    const sifted = await Effect.runPromise(sifting({from: 'ballots', where: 'terms["weight"] > 1', rows: ballots}))

    expect(Result.isSuccess(sifted) && sifted.success.kept.map((row) => row.candidateKey)).toEqual(['a'])
    expect(Result.isSuccess(sifted) && sifted.success.unevaluable).toEqual([
      {rows: 1, reason: expect.stringContaining('No such key: weight')},
    ])

    const assets = [asset({seq: 1, scale: 1}), asset({seq: 2, scale: null}), asset({seq: 3, scale: 4})]
    const overNull = await Effect.runPromise(sifting({from: 'assets', where: 'scale < 2', rows: assets}))

    expect(Result.isSuccess(overNull) && overNull.success.kept.map((row) => row.seq)).toEqual([1])
    expect(Result.isSuccess(overNull) && overNull.success.unevaluable).toEqual([])

    const allNull = await Effect.runPromise(
      sifting({from: 'assets', where: 'scale < 2', rows: [asset({seq: 2, scale: null})]}),
    )
    expect(Result.getOrThrow(allNull)).toEqual({kept: [], unevaluable: []})

    const everyRow = await Effect.runPromise(sifting({from: 'ballots', where: 'size(score) > 1', rows: ballots}))

    expect(Result.isFailure(everyRow)).toBe(true)
    expect(Result.isFailure(everyRow) && everyRow.failure.message).toContain('could not be run')
  })
})

describe('paging twice over the row kinds that carry no seq', () => {
  const ROWS = 9

  const PAGE = 5

  const NO_SORT: readonly Order[] | undefined = undefined

  const RUN = {
    id: 1,
    revision: 'r1',
    at: 1000,
    observation: 'o1',
    route: '/',
    designFile: 'F',
    designNode: '1:2',
    designHash: 'dh',
    pageHash: 'ph',
    strategyNearness: 'boxes',
    strategyAssignment: 'flat-assignment',
    strategyText: 'words',
    strategyStructure: 'tree',
    strategyNaming: 'unstated',
    channelOrder: 'rgb',
    alignmentPx: 1,
    placementPercentOfSeparation: '10',
    lengthPx: 1,
    angleDegrees: 1,
    areaOverlapPercent: '50',
    flatAreaDeltaE2000: 1,
    provisionalTextAndEdgeDeltaE2000: 1,
    boundNotationDeltaE2000: 0,
    groupingWinsByRatio: '2',
    outrankedBy: 'score',
    pairingNearestRatio: 1,
    missingCost: 1,
    extraCost: 1,
    wrapperOpenCost: 1,
    wrapperExtendCost: 1,
    reportWhenExpectedByChanceBelow: 0.05,
    bandIncumbent: 0.5,
    bandMargin: 0.1,
    bandConfidence: 0,
    bandScored: 0,
    bandMint: 2,
    bandRetire: 3,
    pairsMatched: 1,
    pairsTentative: 0,
    pairsLost: 0,
    pairsOrphaned: 0,
    deltasReported: null,
    deltasHonoured: null,
    deltasViolated: null,
    deltasAdvisory: null,
    scoredUnpaired: null,
    designMs: 1,
    measureMs: 1,
    pairMs: 1,
    totalMs: 3,
    traceId: null,
    widthProbes: null,
    checkout: null,
    branch: null,
    head: null,
    dirty: null,
    treeUnread: null,
    codeVersion: null,
    codeCommit: null,
    codeDirty: null,
    codeUnread: null,
    ballotsReclaimed: null,
    observationsReclaimed: null,
  }

  const OBSERVATION = {
    object: 'ob1',
    key: '1:2',
    model: 'dom',
    revision: 'r1',
    observation: 'o1',
    width: 1440,
    widthFrom: 1200,
    widthTo: 1600,
    widthFromEdge: 'range',
    widthToEdge: 'range',
    parentKey: null,
    name: null,
    boxX: 0,
    boxY: 0,
    boxW: 10,
    boxH: 10,
    boxless: null,
    text: null,
    fingerprint: null,
    unitKey: null,
    at: 1000,
  }

  const TOKEN = {
    source: 'page',
    kind: 'use',
    token: '--radius',
    value: '4px',
    unresolved: null,
    element: 'e1',
    property: 'border-radius',
    declared: 'var(--radius)',
    sheet: null,
    selector: null,
    width: 1440,
    taken: 'live',
    declarations: 1,
  }

  const pagedTwice = <Row extends Readonly<Record<string, unknown>>>(rows: readonly Row[]) => {
    const first = paged({
      results: ordered(rows, NO_SORT),
      limit: PAGE,
      cursor: undefined,
      unevaluable: NOTHING_UNEVALUABLE,
    })
    const second = paged({
      results: ordered(rows.toReversed(), NO_SORT),
      limit: PAGE,
      cursor: first.next ?? undefined,
      unevaluable: NOTHING_UNEVALUABLE,
    })
    return [...first.results, ...second.results]
  }

  const distinct = (seen: readonly (string | number)[]): number => new Set(seen).size

  it('answers each run, each observation and each token row exactly once across two pages, whatever order the rows came back in', () => {
    const runs = Array.from({length: ROWS}, (unused, index) => StoredRunSchema.parse({...RUN, id: index + 1}))
    const observations = Array.from({length: ROWS}, (unused, index) =>
      ObservationFactsSchema.parse({...OBSERVATION, object: `ob${String(index + 1)}`}),
    )
    const tokens = Array.from({length: ROWS}, (unused, index) =>
      TokenRowSchema.parse({...TOKEN, element: `e${String(index + 1)}`}),
    )

    const pagedRuns = pagedTwice(runs)
    const pagedObservations = pagedTwice(observations)
    const pagedTokens = pagedTwice(tokens)

    expect(pagedRuns).toHaveLength(ROWS)
    expect(distinct(pagedRuns.map((row) => row.id))).toBe(ROWS)
    expect(pagedObservations).toHaveLength(ROWS)
    expect(distinct(pagedObservations.map((row) => row.object))).toBe(ROWS)
    expect(pagedTokens).toHaveLength(ROWS)
    expect(distinct(pagedTokens.map((row) => row.element))).toBe(ROWS)
  })
})
