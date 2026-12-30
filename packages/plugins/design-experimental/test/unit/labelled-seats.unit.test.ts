import {z} from 'zod'
import {readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import {LabelledSetSchema, scoreSeats, SeatSchema} from '../utils/seat-score.js'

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

  const read = (name: string): unknown =>
    JSON.parse(readFileSync(new URL(`../fixtures/labelled-seats/${name}`, import.meta.url), 'utf8'))

  const frames = [
    {name: 'features-2570-1747', expected: {labelled: 6, right: 4, wrong: 2, refused: 0, absent: 0, shared: 0}},
    {name: 'bento-3678-5042', expected: {labelled: 3, right: 3, wrong: 0, refused: 0, absent: 0, shared: 0}},
    {name: 'hero-2262-8883', expected: {labelled: 5, right: 4, wrong: 0, refused: 1, absent: 0, shared: 1}},
    {name: 'login-3678-6002', expected: {labelled: 8, right: 3, wrong: 1, refused: 4, absent: 0, shared: 1}},
    {name: 'navbar-2683-3451', expected: {labelled: 12, right: 10, wrong: 1, refused: 1, absent: 0, shared: 0}},
    {name: 'navbar-2683-3450', expected: {labelled: 5, right: 4, wrong: 1, refused: 0, absent: 0, shared: 0}},
  ]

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
