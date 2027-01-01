const NOTHING = 0

const HALF = 0.5

const WHOLE = 1

const BOTH_SIDES = 2

const THRESHOLD_NOISE = 2

const GAP_NOISE = 4

const ANSWER_NOISE = 2

const laplace = (input: {readonly uniform: number; readonly scale: number}): number => {
  const centred = input.uniform - HALF
  const reach = WHOLE - BOTH_SIDES * Math.abs(centred)
  return -input.scale * Math.sign(centred) * Math.log(Math.max(reach, Number.MIN_VALUE))
}

export type LadderAnswer =
  | {readonly asked: string; readonly from: 'public'; readonly answered: number}
  | {readonly asked: string; readonly from: 'reserve'; readonly answered: number}
  | {readonly asked: string; readonly from: 'refused'; readonly why: string}

export type Ladder = {
  readonly spent: number
  readonly drawn: number
  readonly threshold: number
  readonly answers: readonly LadderAnswer[]
}

export type LadderRules = {
  readonly tolerance: number
  readonly noise: number
  readonly budget: number
  readonly uniform: (draw: number) => number
}

export const openLadder = (rules: LadderRules): Ladder => ({
  spent: NOTHING,
  drawn: WHOLE,
  threshold: rules.tolerance + laplace({uniform: rules.uniform(NOTHING), scale: THRESHOLD_NOISE * rules.noise}),
  answers: [],
})

const SPENT = 'the reserve budget is spent, so this question needs a page the selection has never seen'

export const askLadder = (input: {
  readonly held: Ladder
  readonly rules: LadderRules
  readonly asked: string
  readonly onPublic: number
  readonly onReserve: number
}): Ladder => {
  const {held, rules} = input
  if (held.spent >= rules.budget)
    return {...held, answers: [...held.answers, {asked: input.asked, from: 'refused', why: SPENT}]}
  const gap = laplace({uniform: rules.uniform(held.drawn), scale: GAP_NOISE * rules.noise})
  if (Math.abs(input.onReserve - input.onPublic) <= held.threshold + gap)
    return {
      ...held,
      drawn: held.drawn + WHOLE,
      answers: [...held.answers, {asked: input.asked, from: 'public', answered: input.onPublic}],
    }
  const told =
    input.onReserve + laplace({uniform: rules.uniform(held.drawn + WHOLE), scale: ANSWER_NOISE * rules.noise})
  return {
    spent: held.spent + WHOLE,
    drawn: held.drawn + BOTH_SIDES + WHOLE,
    threshold:
      rules.tolerance +
      laplace({uniform: rules.uniform(held.drawn + BOTH_SIDES), scale: THRESHOLD_NOISE * rules.noise}),
    answers: [...held.answers, {asked: input.asked, from: 'reserve', answered: told}],
  }
}

const SPIN = 127.1

const SKEW = 43_758.5453

export const seededUniform =
  (seed: number) =>
  (draw: number): number => {
    const mixed = Math.sin((draw + seed + WHOLE) * SPIN) * SKEW
    return mixed - Math.floor(mixed)
  }
