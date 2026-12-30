import {z} from 'zod'
import {readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import {readOutscored} from '../../src/check/outscored.js'
import {type Edge, ScoreSchema} from '../../src/model/edge.js'
import {readQuality} from '../../src/check/pairing-quality.js'
import {LabelledSetSchema, scoreSeats, SeatSchema} from '../utils/seat-score.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import {
  bootstrapSeparation,
  type FrameSeat,
  isLineage,
  isSibling,
  readAssignmentGap,
  readComponentJoin,
  readCycleAgreement,
  readEccentricity,
  readFalseAlarms,
  readNullQuantile,
  readReciprocalMargin,
  readRivalMargin,
  readSurvival,
  readTermLead,
  separates,
} from '../utils/seat-figures.js'

describe('a labelled frame is scored against the answer the instrument gave', () => {
  const TallySchema = z.strictObject({
    total: z.number().int(),
    matched: z.number().int(),
    orphan: z.number().int(),
    unevaluable: z.number().int(),
  })

  const AnsweredSchema = z.strictObject({
    note: z.string().min(1),
    head: z.string().min(1),
    rightPage: z.strictObject({
      route: z.string().min(1),
      revision: z.string().min(1),
      designSource: z.string().min(1),
      verdict: z.string().min(1),
      edges: TallySchema,
      quality: z.strictObject({
        score: z.number(),
        nodes: z.number().int(),
        seated: z.number().int(),
        missed: z.number().int(),
      }),
      seats: z.array(SeatSchema).min(1),
    }),
    wrongPage: z.strictObject({
      route: z.string().min(1),
      designSource: z.string().min(1),
      edges: TallySchema,
      accounted: z.strictObject({total: z.number().int(), unmatched: z.number().int()}).optional(),
      seats: z.array(SeatSchema).min(1),
    }),
  })

  const BallotSchema = z.strictObject({
    candidate: z.string().min(1),
    score: z.number(),
    terms: ScoreSchema.shape.terms,
    chosen: z.boolean(),
  })

  const SeatedSchema = z.strictObject({
    page: z.string().min(1).nullable(),
    relation: z.string().min(1).nullable(),
    reason: z.string().min(1).nullable(),
    confidence: z.number().nullable(),
    margin: z.number().nullable(),
    ballots: z.array(BallotSchema),
  })

  const TriangleSchema = z.strictObject({
    component: z.string().min(1).nullable(),
    stampedComponent: z.string().min(1).nullable(),
    named: z.array(z.string().min(1)),
    stamped: z.array(z.string().min(1)),
  })

  const CanonicalSchema = z.strictObject({
    design: z.number().int(),
    page: z.number().int(),
    pairs: z.array(
      z.strictObject({
        member: z.string().min(1),
        unit: z.string().min(1),
        memberSeat: z.string().min(1).nullable(),
        unitSeat: z.string().min(1).nullable(),
      }),
    ),
  })

  const BallotsSchema = z.strictObject({
    note: z.string().min(1),
    frames: z.record(
      z.string().min(1),
      z.strictObject({
        revision: z.number().int(),
        head: z.string().min(1),
        seats: z.record(z.string().min(1), SeatedSchema),
        canonical: CanonicalSchema,
        triangles: z.record(z.string().min(1), TriangleSchema),
      }),
    ),
    recorded: z.array(
      SeatedSchema.safeExtend({
        run: z.string().min(1),
        revision: z.number().int(),
        design: z.string().min(1),
        head: z.string().min(1),
        observation: z.string().min(1),
        route: z.string().min(1),
        element: z.strictObject({name: z.string().min(1), width: z.number(), height: z.number()}),
      }),
    ),
  })

  const read = (name: string): unknown =>
    JSON.parse(readFileSync(new URL(`../fixtures/labelled-seats/${name}`, import.meta.url), 'utf8'))

  const asEdge = (input: {readonly design: string; readonly seat: z.infer<typeof SeatedSchema>}): Edge | null => {
    const {page} = input.seat
    if (page === null) return null
    return {
      kind: 'fom-dom',
      left: {model: 'fom', key: input.design},
      right: {model: 'dom', key: page},
      relation: 'equivalent',
      reason: {
        by: 'vote',
        ballots: input.seat.ballots.map((ballot) => ({
          candidate: {model: 'dom', key: ballot.candidate},
          score: {total: ballot.score, terms: ballot.terms},
          chosen: ballot.chosen,
        })),
      },
      confidence: input.seat.confidence ?? 0,
      margin: input.seat.margin ?? 0,
      moved: null,
    }
  }

  const doubted = (input: {readonly design: string; readonly seat: z.infer<typeof SeatedSchema>}): boolean => {
    const edge = asEdge(input)
    return edge !== null && readOutscored(edge) !== null
  }

  const fitsTheBox = (ballot: z.infer<typeof BallotSchema>): number => ballot.terms.geometry ?? 0

  const outscoredBy = (seat: z.infer<typeof SeatedSchema>): number | null => {
    const chosen = seat.ballots.find((ballot) => ballot.chosen)
    const rivals = seat.ballots.filter((ballot) => !ballot.chosen).map(fitsTheBox)
    if (seat.page === null || chosen === undefined || rivals.length === 0) return null
    return Math.max(...rivals) / fitsTheBox(chosen)
  }

  const decidedOn = (input: {readonly design: string; readonly seat: z.infer<typeof SeatedSchema>}): number | null => {
    const edge = asEdge(input)
    if (edge === null) return null
    const standing: StandingEntry = {at: edgeStanding(edge), standing: {state: 'matched', edge, runs: 2}}
    return readQuality(reviveMapping({edges: [edge], standings: [standing], revision: 'r', fingerprints: null}), null)
      .decided
  }

  const atCertainty = (values: readonly number[]) => values.filter((value) => value > 1 - Number.EPSILON).length

  const frames = [
    {name: 'features-2570-1747', expected: {labelled: 6, right: 4, wrong: 2, refused: 0, absent: 0, shared: 0}},
    {name: 'bento-3678-5042', expected: {labelled: 3, right: 3, wrong: 0, refused: 0, absent: 0, shared: 0}},
    {name: 'hero-2262-8883', expected: {labelled: 5, right: 4, wrong: 0, refused: 1, absent: 0, shared: 1}},
    {name: 'login-3678-6002', expected: {labelled: 8, right: 3, wrong: 1, refused: 4, absent: 0, shared: 1}},
    {name: 'navbar-2683-3451', expected: {labelled: 12, right: 10, wrong: 1, refused: 1, absent: 0, shared: 0}},
    {name: 'navbar-2683-3450', expected: {labelled: 5, right: 4, wrong: 1, refused: 0, absent: 0, shared: 0}},
  ]

  type Figured = {
    readonly seat: z.infer<typeof SeatedSchema>
    readonly design: string
    readonly frame: readonly FrameSeat[]
    readonly triangle: z.infer<typeof TriangleSchema>
  }

  const FIGURES: Readonly<Record<string, (input: Figured) => number | null>> = {
    'margin, lineage excluded': ({seat}) => seat.margin,
    confidence: ({seat}) => seat.confidence,
    'margin, every rival': ({seat}) => readRivalMargin(seat),
    'margin, kin only': ({seat}) => readRivalMargin(seat, isLineage),
    'margin, siblings only': ({seat}) => readRivalMargin(seat, isSibling),
    eccentricity: ({seat}) => readEccentricity(seat),
    'extent lead': ({seat}) => readTermLead(seat, ['extent']),
    'geometry lead': ({seat}) => readTermLead(seat, ['geometry']),
    'identity lead': ({seat}) => readTermLead(seat, ['text', 'label', 'mark']),
    'reciprocal margin': ({seat, design, frame}) =>
      readReciprocalMargin({seat, others: frame.filter((one) => one.design !== design)}),
    'null quantile': ({seat, frame}) => readNullQuantile({seat, frame}),
    'false alarms': ({seat, frame}) => readFalseAlarms({seat, frame}),
    'survival, noise 0.1': ({seat, design, frame}) =>
      readSurvival({frame, design, page: seat.page, noise: 0.1, draws: 200, seed: 20261230}),
    'survival, noise 0.5': ({seat, design, frame}) =>
      readSurvival({frame, design, page: seat.page, noise: 0.5, draws: 200, seed: 20261230}),
    'assignment gap': ({seat, design, frame}) => readAssignmentGap({frame, design, page: seat.page}),
    'cycle agreement': ({triangle}) => readCycleAgreement(triangle),
    'component join': ({triangle}) => readComponentJoin(triangle),
  }

  const to3 = (value: number) => Math.round(value * 1000) / 1000

  type Scored = {readonly answer: 'right' | 'wrong'; readonly frame: string; readonly figured: Figured}

  const scoredSeatsOfFrame = (input: {
    readonly name: string
    readonly held: z.infer<typeof BallotsSchema>['frames']
  }): readonly Scored[] => {
    const labelled = LabelledSetSchema.parse(read(`${input.name}.json`))
    const answered = AnsweredSchema.parse(read(`${input.name}.answered.json`))
    const frame = input.held[input.name]
    if (frame === undefined) throw new Error(`no ballots were recorded for ${input.name}`)
    const frameSeats: readonly FrameSeat[] = Object.entries(frame.seats).map(([design, seat]) => ({design, seat}))
    return scoreSeats({labels: labelled.labels, seats: answered.rightPage.seats}).rows.flatMap(
      (row): readonly Scored[] => {
        const seat = frame.seats[row.design]
        const triangle = frame.triangles[row.design]
        if (seat === undefined || triangle === undefined) return []
        if (row.answer !== 'right' && row.answer !== 'wrong') return []
        return [
          {
            answer: row.answer,
            frame: input.name,
            figured: {seat, design: row.design, frame: frameSeats, triangle},
          },
        ]
      },
    )
  }

  const separationByFigure = (held: z.infer<typeof BallotsSchema>['frames']) => {
    const scored = frames.flatMap((frame) => scoredSeatsOfFrame({name: frame.name, held}))
    const table: Record<string, readonly [number, number, number, number]> = {}
    for (const [name, figure] of Object.entries(FIGURES)) {
      const valued = scored.map((row) => ({...row, value: figure(row.figured)}))
      const kept = valued.flatMap((row) => (row.value === null ? [] : [{...row, value: row.value}]))
      const pages = frames.map((frame) => ({
        right: kept.filter((row) => row.frame === frame.name && row.answer === 'right').map((row) => row.value),
        wrong: kept.filter((row) => row.frame === frame.name && row.answer === 'wrong').map((row) => row.value),
      }))
      const auc = separates(
        kept.filter((row) => row.answer === 'right').map((row) => row.value),
        kept.filter((row) => row.answer === 'wrong').map((row) => row.value),
      )
      const interval = bootstrapSeparation({pages, draws: 2000, seed: 20261230, alpha: 0.1})
      table[name] = [to3(auc), to3(interval.low), to3(interval.high), kept.length]
    }
    return table
  }

  const measureBySeat = (
    held: z.infer<typeof BallotsSchema>['frames'],
    measure: (input: {readonly design: string; readonly seat: z.infer<typeof SeatedSchema>}) => number | null,
  ) => {
    const byAnswer = {right: [] as number[], wrong: [] as number[], refused: [] as number[]}
    for (const frame of frames) {
      const labelled = LabelledSetSchema.parse(read(`${frame.name}.json`))
      const answered = AnsweredSchema.parse(read(`${frame.name}.answered.json`))
      const seats = held[frame.name]?.seats
      if (seats === undefined) throw new Error(`no ballots were recorded for ${frame.name}`)
      for (const row of scoreSeats({labels: labelled.labels, seats: answered.rightPage.seats}).rows) {
        const seat = seats[row.design]
        if (seat === undefined || row.answer === 'absent') continue
        const measured = measure({design: row.design, seat})
        if (measured !== null) byAnswer[row.answer].push(measured)
      }
    }
    return byAnswer
  }

  it('scores every frame on its own page and on the wrong one, answers right only where a probe followed, and tells siblings apart by their mark', () => {
    const totals = {labelled: 0, right: 0, wrong: 0, refused: 0, refusedElsewhere: 0}

    for (const frame of frames) {
      const labelled = LabelledSetSchema.parse(read(`${frame.name}.json`))
      const answered = AnsweredSchema.parse(read(`${frame.name}.answered.json`))
      expect(answered.head, frame.name).toBe(labelled.head)
      expect(answered.rightPage.route, frame.name).toBe(labelled.page.route)
      expect(answered.wrongPage.route, frame.name).toBe(labelled.wrongPage.route)
      expect(answered.rightPage.edges.unevaluable, frame.name).toBe(0)
      expect(answered.wrongPage.edges.unevaluable, frame.name).toBe(0)

      const onThePage = scoreSeats({labels: labelled.labels, seats: answered.rightPage.seats})
      expect(onThePage, frame.name).toMatchObject(frame.expected)

      const elsewhere = scoreSeats({labels: labelled.labels, seats: answered.wrongPage.seats})
      expect(elsewhere, frame.name).toMatchObject({
        labelled: frame.expected.labelled,
        right: 0,
        wrong: 0,
        refused: frame.expected.labelled,
        absent: 0,
      })

      const neverFollowed = labelled.labels.filter((label) => !label.probe.followed).map((label) => label.design)
      const notRight = onThePage.rows.filter((row) => row.answer !== 'right').map((row) => row.design)
      expect(notRight, frame.name).toEqual(neverFollowed)

      const nothingSeated = scoreSeats({labels: labelled.labels, seats: []})
      expect(nothingSeated, frame.name).toMatchObject({
        right: 0,
        wrong: 0,
        refused: 0,
        absent: frame.expected.labelled,
      })

      totals.labelled += onThePage.labelled
      totals.right += onThePage.right
      totals.wrong += onThePage.wrong
      totals.refused += onThePage.refused
      totals.refusedElsewhere += elsewhere.refused
    }

    expect(totals).toEqual({labelled: 39, right: 28, wrong: 5, refused: 6, refusedElsewhere: 39})

    const ballots = BallotsSchema.parse(read('seat-ballots.json'))
    const doubt = {right: 0, wrong: 0, refused: 0}
    for (const frame of frames) {
      const labelled = LabelledSetSchema.parse(read(`${frame.name}.json`))
      const answered = AnsweredSchema.parse(read(`${frame.name}.answered.json`))
      const held = ballots.frames[frame.name]
      if (held === undefined) throw new Error(`no ballots were recorded for ${frame.name}`)
      expect(held.head, frame.name).toBe(answered.head)
      expect(String(held.revision), frame.name).toBe(answered.rightPage.revision)
      const scored = scoreSeats({labels: labelled.labels, seats: answered.rightPage.seats})
      for (const row of scored.rows) {
        const seat = held.seats[row.design]
        if (seat === undefined) throw new Error(`no ballots were recorded for ${row.design}`)
        if (row.answer === 'absent') continue
        if (doubted({design: row.design, seat})) doubt[row.answer] += 1
      }
    }

    expect(
      doubt,
      'the cost of the doubt on the labelled corpus is nothing: no seat a probe followed to its element is called into question, and the five wrong seats of this corpus are a different defect from the one the reading names — each is a sibling, a parent or a child whose box the design states at the same size, so every candidate agrees with the box about equally and the seat was lost on extent or on tree position, not against the box',
    ).toEqual({right: 0, wrong: 0, refused: 0})

    expect(
      ballots.recorded.map((seat) => [seat.revision, seat.design, doubted({design: seat.design, seat})]),
      'the seats three acceptance runs recorded as wrong are every one of them named: the newsletter run seated a 129x40 Buttons node on a 4.7x9.3 path inside its own arrow icon, five times over, the CTA run seated the 40x40 circle of a button on the page section at both widths, and the pricing run seated a 40x40 frame on the 16x16 svg the 40x40 span it states holds',
    ).toEqual([
      [1024, '2683:2861', true],
      [1025, '2682:18474', true],
      [1026, '2683:2861', true],
      [1027, '2682:18474', true],
      [1028, '2683:2861', true],
      [1036, 'I2662:2013;2400:28990', true],
      [1037, 'I2683:1154;2400:28990', true],
      [1064, 'I2540:7864;2523:7364', true],
    ])

    const outscoredByAnswer = measureBySeat(ballots.frames, (input) => outscoredBy(input.seat))
    const recordedBy = ballots.recorded.flatMap((seat) => {
      const by = outscoredBy(seat)
      return by === null ? [] : [by]
    })

    expect(
      {
        right: outscoredByAnswer.right.length,
        wrong: outscoredByAnswer.wrong.length,
        refused: outscoredByAnswer.refused.length,
        recorded: recordedBy.length,
        overRightAndWrong: Number(Math.max(...outscoredByAnswer.right, ...outscoredByAnswer.wrong).toFixed(4)),
        underRecorded: Number(Math.min(...recordedBy).toFixed(4)),
      },
      'the figure the doubt is read off is the ratio between the geometry term of the best candidate the pairing passed over and of the one it seated, and it separates this corpus outright: over every seat a probe followed and every seat it found on the wrong element it reads at most 1, the seated element being the one that fits the stated box best or tying for it, while every seat an acceptance run recorded as wrong reads at least 1.3281 — the pricing CTA, a 40x40 frame seated on the 16x16 svg inside its own 40x40 span, which is the narrowest of them because the geometry term is the mean of a nearness and an overlap and a concentric child is as near as its parent. A threshold anywhere inside that gap fires on all eight recorded seats and on none of the 33 labelled ones; the two seats this reading cannot answer at all carry no ballots, and no refused seat carries an edge to read a ratio off, which is why 31 of the 39 labelled seats answer it. It is a ratio and not the geometry lead of the figure table above, which is a difference and reads 0.569 there: a difference cannot say that a rival fits a small box better than the seated element fits it',
    ).toEqual({right: 27, wrong: 4, refused: 0, recorded: 8, overRightAndWrong: 1, underRecorded: 1.3281})

    const decidedByAnswer = measureBySeat(ballots.frames, decidedOn)

    expect(
      {
        right: decidedByAnswer.right.length,
        wrong: decidedByAnswer.wrong.length,
        refused: decidedByAnswer.refused.length,
        rightAtCertainty: atCertainty(decidedByAnswer.right),
        wrongAtCertainty: atCertainty(decidedByAnswer.wrong),
      },
      'decided reads its highest value on three of the five wrong seats of this corpus, and on no refused seat at all because a refused design node carries no edge to read a margin off, so the figure a caller would reach for to tell a wrong seat from a right one is at its most reassuring exactly where the seat is wrong',
    ).toEqual({right: 28, wrong: 5, refused: 0, rightAtCertainty: 13, wrongAtCertainty: 3})

    expect(
      separates(decidedByAnswer.right, decidedByAnswer.wrong),
      'over the 140 pairs of one right seat and one wrong seat, decided reads lower on the wrong one half the time, which is chance: the margin it is read off compares the winner against the best rival outside its own ancestor and descendant chain, and a wrong seat is most often the ancestor, the descendant or the sibling of the right element, so it has no such rival and the comparison uses zero',
    ).toBeCloseTo(0.468, 3)

    expect(
      separationByFigure(ballots.frames),
      'every truth-free figure the research corpus names for this question, measured on the same labelled seats as AUC for "lower on a wrong seat than on a right one", with a 90% interval from 2000 bootstrap draws over the six pages rather than over the seats, which are correlated within a page, and the count of seats the figure is defined on: none of the seventeen reaches 0.85 with an interval above chance, so there is still no figure a caller can read to tell a wrong seat from a right one, and a check must not grow one off these ballots. Two seats of the thirty-three carry no ballot at all, because the pairing carried them through another node rather than voting on them, which is why every ballot-derived figure is defined on thirty-one. The last two rows are the cycle the corpus names as its one truth-free accuracy estimate, and they are the reason it cannot be read here: the source cycle closes on all thirty-three paired seats and agrees on every one of them, the five wrong seats included, because the edge it is read through is built by composing that very seat with the stamp on the element it took, and the component route never joins at all because the two edge kinds key the same model in two different spaces',
    ).toEqual({
      'margin, lineage excluded': [0.468, 0.291, 0.706, 33],
      confidence: [0.721, 0.448, 0.894, 33],
      'margin, every rival': [0.481, 0.228, 0.667, 31],
      'margin, kin only': [0.5, 0.286, 0.653, 31],
      'margin, siblings only': [0.509, 0.345, 0.706, 31],
      eccentricity: [0.407, 0.118, 0.667, 31],
      'extent lead': [0.745, 0.438, 0.93, 31],
      'geometry lead': [0.569, 0.3, 0.775, 31],
      'identity lead': [0.407, 0.313, 0.5, 31],
      'reciprocal margin': [0.389, 0.057, 0.667, 31],
      'null quantile': [0.731, 0.5, 0.93, 31],
      'false alarms': [0.699, 0.494, 0.908, 31],
      'survival, noise 0.1': [0.668, 0.415, 0.806, 33],
      'survival, noise 0.5': [0.654, 0.357, 0.806, 33],
      'assignment gap': [0.671, 0.419, 0.804, 33],
      'cycle agreement': [0.5, 0.5, 0.5, 33],
      'component join': [0.5, 0.5, 0.5, 3],
    })

    expect(
      frames.map((frame) => {
        const canonical = ballots.frames[frame.name]?.canonical
        if (canonical === undefined) throw new Error(`no canonical edges were recorded for ${frame.name}`)
        const labels = new Set(LabelledSetSchema.parse(read(`${frame.name}.json`)).labels.map((label) => label.design))
        const seated = canonical.pairs.filter((pair) => pair.memberSeat !== null && pair.unitSeat !== null)
        return {
          frame: frame.name,
          design: canonical.design,
          seated: seated.length,
          labelled: seated.filter((pair) => labels.has(pair.member) || labels.has(pair.unit)).length,
          holds: seated.filter((pair) => pair.memberSeat === pair.unitSeat).length,
        }
      }),
      'the third route back from a design node to the element it was seated on is the only one whose two other legs are computed without the seat: the canonical membership of the design tree and of the page tree, which settle reads off each tree on its own. It is also the one this corpus cannot score. Two design nodes in six frames are a member of a canonical unit at all, both of them in the bento frame, both hold, and neither is a labelled seat — so the one figure in this grading that would be independent evidence about a seat has no labelled seat to be read at',
    ).toEqual([
      {frame: 'features-2570-1747', design: 0, seated: 0, labelled: 0, holds: 0},
      {frame: 'bento-3678-5042', design: 2, seated: 2, labelled: 0, holds: 2},
      {frame: 'hero-2262-8883', design: 0, seated: 0, labelled: 0, holds: 0},
      {frame: 'login-3678-6002', design: 0, seated: 0, labelled: 0, holds: 0},
      {frame: 'navbar-2683-3451', design: 0, seated: 0, labelled: 0, holds: 0},
      {frame: 'navbar-2683-3450', design: 0, seated: 0, labelled: 0, holds: 0},
    ])

    const siblings = LabelledSetSchema.parse(read('bento-3678-5042.json'))
    expect(new Set(siblings.labels.map((label) => label.line)).size).toBe(1)
    const marks = siblings.labels.flatMap((label) => (label.mark === null ? [] : [label.mark]))
    expect(marks).toHaveLength(siblings.labels.length)
    const shifted = siblings.labels.map((label, index) => {
      const neighbour = marks[(index + 1) % marks.length]
      if (neighbour === undefined) throw new Error('a rotation over a non-empty list has a neighbour for every row')
      return {design: label.design, line: label.line, key: `row@${neighbour}`, also: []}
    })
    expect(scoreSeats({labels: siblings.labels, seats: shifted})).toMatchObject({right: 0, wrong: 3})
  })
})
