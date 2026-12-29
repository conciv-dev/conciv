import {z} from 'zod'

const LabelledSeatSchema = z.strictObject({
  design: z.string().min(1),
  line: z.number().int().positive(),
  element: z.string().min(1),
  states: z.string().min(1),
  builds: z.string().min(1),
  probe: z.strictObject({
    changed: z.string().min(1),
    followed: z.boolean(),
    reading: z.string().min(1),
  }),
})

export const LabelledSetSchema = z.strictObject({
  head: z.string().min(1),
  design: z.strictObject({file: z.string().min(1), node: z.string().min(1)}),
  page: z.strictObject({
    project: z.string().min(1),
    route: z.string().min(1),
    file: z.string().min(1),
    width: z.number().int().positive(),
  }),
  wrongPage: z.strictObject({route: z.string().min(1), why: z.string().min(1)}),
  labels: z.array(LabelledSeatSchema).min(1),
})

export const SeatSchema = z.strictObject({design: z.string().min(1), line: z.number().int().positive().nullable()})

export type LabelledSeat = z.infer<typeof LabelledSeatSchema>

export type Seat = z.infer<typeof SeatSchema>

export type ScoredSeat = {
  readonly design: string
  readonly labelled: number
  readonly seated: number | null
  readonly answer: 'right' | 'wrong' | 'refused' | 'absent'
}

export type SeatScore = {
  readonly rows: readonly ScoredSeat[]
  readonly labelled: number
  readonly right: number
  readonly wrong: number
  readonly refused: number
  readonly absent: number
}

const readAnswer = (labelled: number, seat: Seat | undefined): ScoredSeat['answer'] => {
  if (seat === undefined) return 'absent'
  if (seat.line === null) return 'refused'
  return seat.line === labelled ? 'right' : 'wrong'
}

export const scoreSeats = (input: {
  readonly labels: readonly LabelledSeat[]
  readonly seats: readonly Seat[]
}): SeatScore => {
  const seated = new Map(input.seats.map((seat) => [seat.design, seat] as const))
  const rows = input.labels.map((label): ScoredSeat => {
    const seat = seated.get(label.design)
    return {
      design: label.design,
      labelled: label.line,
      seated: seat?.line ?? null,
      answer: readAnswer(label.line, seat),
    }
  })
  const count = (answer: ScoredSeat['answer']): number => rows.filter((row) => row.answer === answer).length
  return {
    rows,
    labelled: rows.length,
    right: count('right'),
    wrong: count('wrong'),
    refused: count('refused'),
    absent: count('absent'),
  }
}
