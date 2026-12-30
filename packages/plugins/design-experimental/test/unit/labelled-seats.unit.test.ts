import {z} from 'zod'
import {readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import {readOutscored} from '../../src/check/outscored.js'
import {type Edge, ScoreSchema} from '../../src/model/edge.js'
import {readQuality} from '../../src/check/pairing-quality.js'
import {LabelledSetSchema, scoreSeats, SeatSchema} from '../utils/seat-score.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'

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

  const BallotsSchema = z.strictObject({
    note: z.string().min(1),
    frames: z.record(
      z.string().min(1),
      z.strictObject({
        revision: z.number().int(),
        head: z.string().min(1),
        seats: z.record(z.string().min(1), SeatedSchema),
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

  const decidedOn = (input: {readonly design: string; readonly seat: z.infer<typeof SeatedSchema>}): number | null => {
    const edge = asEdge(input)
    if (edge === null) return null
    const standing: StandingEntry = {at: edgeStanding(edge), standing: {state: 'matched', edge, runs: 2}}
    return readQuality(reviveMapping({edges: [edge], standings: [standing], revision: 'r', fingerprints: null}), null)
      .decided
  }

  const atCertainty = (values: readonly number[]) => values.filter((value) => value > 1 - Number.EPSILON).length

  const separates = (right: readonly number[], wrong: readonly number[]) =>
    right
      .flatMap((one) => wrong.map((other): number => (other < one ? 1 : other === one ? 0.5 : 0)))
      .reduce((all, one) => all + one, 0) /
    (right.length * wrong.length)

  const frames = [
    {name: 'features-2570-1747', expected: {labelled: 6, right: 4, wrong: 2, refused: 0, absent: 0, shared: 0}},
    {name: 'bento-3678-5042', expected: {labelled: 3, right: 3, wrong: 0, refused: 0, absent: 0, shared: 0}},
    {name: 'hero-2262-8883', expected: {labelled: 5, right: 4, wrong: 0, refused: 1, absent: 0, shared: 1}},
    {name: 'login-3678-6002', expected: {labelled: 8, right: 3, wrong: 1, refused: 4, absent: 0, shared: 1}},
    {name: 'navbar-2683-3451', expected: {labelled: 12, right: 10, wrong: 1, refused: 1, absent: 0, shared: 0}},
    {name: 'navbar-2683-3450', expected: {labelled: 5, right: 4, wrong: 1, refused: 0, absent: 0, shared: 0}},
  ]

  const decidedBySeat = (held: z.infer<typeof BallotsSchema>['frames']) => {
    const byAnswer = {right: [] as number[], wrong: [] as number[], refused: [] as number[]}
    for (const frame of frames) {
      const labelled = LabelledSetSchema.parse(read(`${frame.name}.json`))
      const answered = AnsweredSchema.parse(read(`${frame.name}.answered.json`))
      const seats = held[frame.name]?.seats
      if (seats === undefined) throw new Error(`no ballots were recorded for ${frame.name}`)
      for (const row of scoreSeats({labels: labelled.labels, seats: answered.rightPage.seats}).rows) {
        const seat = seats[row.design]
        if (seat === undefined || row.answer === 'absent') continue
        const decided = decidedOn({design: row.design, seat})
        if (decided !== null) byAnswer[row.answer].push(decided)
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
      'the seats two acceptance runs recorded as wrong are every one of them named: the newsletter run seated a 129x40 Buttons node on a 4.7x9.3 path inside its own arrow icon, five times over, and the CTA run seated the 40x40 circle of a button on the page section at both widths',
    ).toEqual([
      [1024, '2683:2861', true],
      [1025, '2682:18474', true],
      [1026, '2683:2861', true],
      [1027, '2682:18474', true],
      [1028, '2683:2861', true],
      [1036, 'I2662:2013;2400:28990', true],
      [1037, 'I2683:1154;2400:28990', true],
    ])

    const decidedByAnswer = decidedBySeat(ballots.frames)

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
