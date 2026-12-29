import {readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import {z} from 'zod'
import {LabelledSetSchema, SeatSchema, scoreSeats} from '../utils/seat-score.js'

describe('the features frame is scored against its labelled seats', () => {
  const AnsweredSchema = z.strictObject({
    note: z.string().min(1),
    head: z.string().min(1),
    rightPage: z.strictObject({
      route: z.string().min(1),
      revision: z.string().min(1),
      designSource: z.string().min(1),
      verdict: z.string().min(1),
      edges: z.strictObject({
        total: z.number().int(),
        matched: z.number().int(),
        orphan: z.number().int(),
        unevaluable: z.number().int(),
      }),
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
      edges: z.strictObject({
        total: z.number().int(),
        matched: z.number().int(),
        orphan: z.number().int(),
        unevaluable: z.number().int(),
      }),
      accounted: z.strictObject({total: z.number().int(), unmatched: z.number().int()}),
      seats: z.array(SeatSchema).min(1),
    }),
  })

  const read = (name: string): unknown =>
    JSON.parse(readFileSync(new URL(`../fixtures/labelled-seats/${name}`, import.meta.url), 'utf8'))

  it('scores the right page, the wrong page, and only the seats whose probe never followed', () => {
    const labelled = LabelledSetSchema.parse(read('features-2570-1747.json'))
    const answered = AnsweredSchema.parse(read('features-2570-1747.answered.json'))
    expect(answered.head).toBe(labelled.head)
    expect(answered.wrongPage.route).toBe(labelled.wrongPage.route)

    const onThePage = scoreSeats({labels: labelled.labels, seats: answered.rightPage.seats})
    expect(onThePage).toMatchObject({labelled: 6, right: 4, wrong: 2, refused: 0, absent: 0})

    const elsewhere = scoreSeats({labels: labelled.labels, seats: answered.wrongPage.seats})
    expect(elsewhere).toMatchObject({labelled: 6, right: 0, wrong: 0, refused: 6, absent: 0})
    expect(answered.wrongPage.edges.matched).toBe(0)
    expect(answered.wrongPage.edges.orphan).toBe(answered.wrongPage.edges.total)
    expect(answered.wrongPage.accounted.unmatched).toBe(answered.wrongPage.accounted.total)

    const neverFollowed = labelled.labels.filter((label) => !label.probe.followed).map((label) => label.design)
    const takenWrongly = onThePage.rows.filter((row) => row.answer === 'wrong').map((row) => row.design)
    expect(takenWrongly).toEqual(neverFollowed)

    const refusedEverything = scoreSeats({labels: labelled.labels, seats: []})
    expect(refusedEverything).toMatchObject({right: 0, wrong: 0, refused: 0, absent: 6})
  })
})
