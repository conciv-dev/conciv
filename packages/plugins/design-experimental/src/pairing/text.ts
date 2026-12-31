import {drawPairs} from './noise.js'

const NOT_WORD = /[^a-z0-9]+/g

const BIGRAM = 2

export const normaliseText = (text: string): string => text.toLowerCase().replace(NOT_WORD, ' ').trim()

export const readBigrams = (text: string): ReadonlySet<string> => {
  const grams = new Set<string>()
  for (let at = 0; at + BIGRAM <= text.length; at += 1) grams.add(text.slice(at, at + BIGRAM))
  return grams
}

export const measureDice = (left: ReadonlySet<string>, right: ReadonlySet<string>): number => {
  if (left.size === 0 || right.size === 0) return 0
  let shared = 0
  for (const gram of left) if (right.has(gram)) shared += 1
  return (BIGRAM * shared) / (left.size + right.size)
}

export const TEXT_STRATEGIES = ['blind', 'dice', 'none', 'levels', 'frequency'] as const

export type TextStrategy = (typeof TEXT_STRATEGIES)[number]

export const KEPT_TEXT: TextStrategy = 'levels'

export type Texted = {
  readonly text: string
  readonly words: ReadonlySet<string>
  readonly named: ReadonlySet<string>
}

export type TextCandidates = readonly {readonly one: Texted; readonly others: readonly Texted[]}[]

export type TextReading = {
  readonly strategy: TextStrategy
  readonly text: (one: Texted, other: Texted) => number
  readonly label: (one: Texted, other: Texted) => number | null
  readonly measured: ReadonlyMap<string, number>
}

const NOTHING = 0

const UNSTATED = null

const AGREES = 1

const ONCE = 1

const SAYS_NOTHING = () => NOTHING

const readDiceText = (one: Texted, other: Texted) => measureDice(one.words, other.words)

const namesWhatItSays = (one: Texted) => measureDice(one.named, one.words) === AGREES

const readDiceLabel = (one: Texted, other: Texted): number | null =>
  namesWhatItSays(one) ? UNSTATED : measureDice(one.named, other.words)

const said = (one: Texted) => one.text.length > 0

const bothSaid = (one: Texted, other: Texted) => said(one) && said(other)

const agreesExactly = (one: Texted, other: Texted) => bothSaid(one, other) && one.text === other.text

const FLOOR = 1 / 4000

const readShare = (count: number, over: number) => (over === 0 ? NOTHING : count / over)

const readRatio = (given: number, chance: number) => Math.log(Math.max(given, FLOOR) / Math.max(chance, FLOOR))

type Drawn = readonly (readonly [Texted, Texted])[]

const readLevels = (input: {readonly candidates: TextCandidates; readonly drawn: Drawn}): TextReading => {
  const asked = input.candidates.filter((entry) => said(entry.one) && entry.others.some(said))
  const agreed = asked.filter((entry) => entry.others.some((other) => agreesExactly(entry.one, other))).length
  const agreeGivenMatch = readShare(agreed, asked.length)
  const drawn = input.drawn.filter(([one, other]) => bothSaid(one, other))
  const agreeByChance = readShare(drawn.filter(([one, other]) => agreesExactly(one, other)).length, drawn.length)
  const onAgreement = readRatio(agreeGivenMatch, agreeByChance)
  const onDisagreement = readRatio(AGREES - agreeGivenMatch, AGREES - agreeByChance)
  const span = onAgreement - onDisagreement
  const missing = span === 0 ? NOTHING : -onDisagreement / span
  return {
    strategy: 'levels',
    text: (one, other) => {
      if (!bothSaid(one, other)) return NOTHING
      return one.text === other.text ? AGREES : NOTHING
    },
    label: readDiceLabel,
    measured: new Map([
      ['agreeGivenMatch', agreeGivenMatch],
      ['agreeByChance', agreeByChance],
      ['onAgreement', onAgreement],
      ['onDisagreement', onDisagreement],
      ['missingLevel', missing],
    ]),
  }
}

const UNIQUE_SHARE = 2 / 3

const countStrings = (side: readonly Texted[]): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>()
  for (const one of side) if (said(one)) counts.set(one.text, (counts.get(one.text) ?? NOTHING) + ONCE)
  return counts
}

const readFrequency = (input: {
  readonly left: readonly Texted[]
  readonly right: readonly Texted[]
  readonly drawn: Drawn
}): TextReading => {
  const inLeft = countStrings(input.left)
  const inRight = countStrings(input.right)
  const sizeLeft = [...inLeft.values()].reduce((sum, count) => sum + count, NOTHING)
  const sizeRight = [...inRight.values()].reduce((sum, count) => sum + count, NOTHING)
  const overlap = Math.min(sizeLeft, sizeRight)
  const unmatched = sizeLeft * sizeRight - overlap
  const readWeight = (one: Texted, other: Texted) => {
    if (overlap === 0) return NOTHING
    const inOne = inLeft.get(one.text) ?? ONCE
    const inOther = inRight.get(other.text) ?? ONCE
    const shared = inOne > ONCE || inOther > ONCE ? Math.min(inOne, inOther) : UNIQUE_SHARE
    return Math.log(Math.max((shared * unmatched) / ((inOne * inOther - shared) * overlap), FLOOR))
  }
  const drawn = input.drawn.filter(([one, other]) => bothSaid(one, other))
  const typical = readShare(
    drawn.reduce((sum, [one, other]) => sum + readWeight(one, other), NOTHING),
    drawn.length,
  )
  const scale = typical <= NOTHING ? AGREES : typical
  return {
    strategy: 'frequency',
    text: (one, other) => {
      if (!bothSaid(one, other)) return NOTHING
      return (readWeight(one, other) / scale) * readDiceText(one, other)
    },
    label: readDiceLabel,
    measured: new Map([
      ['typicalWeight', typical],
      ['strings', inLeft.size],
      ['nodesWithText', sizeLeft],
    ]),
  }
}

export const readsText = (input: {
  readonly strategy: TextStrategy
  readonly left: readonly Texted[]
  readonly right: readonly Texted[]
  readonly candidates: TextCandidates
}): TextReading => {
  if (input.strategy === 'none') {
    return {strategy: 'none', text: SAYS_NOTHING, label: readDiceLabel, measured: new Map()}
  }
  if (input.strategy === 'blind') {
    return {strategy: 'blind', text: SAYS_NOTHING, label: SAYS_NOTHING, measured: new Map()}
  }
  const drawn = drawPairs(input.left, input.right)
  if (input.strategy === 'levels') return readLevels({candidates: input.candidates, drawn})
  if (input.strategy === 'frequency') return readFrequency({left: input.left, right: input.right, drawn})
  return {strategy: 'dice', text: readDiceText, label: readDiceLabel, measured: new Map()}
}
