import type {Matcher} from '../services/pair.js'
import type {CoverStage, Solver} from '../services/solver.js'
import type {Framing, Nearness} from './geometry.js'
import type {TextStrategy} from './text.js'

const SLOTS = ['nearness', 'assignment', 'text', 'structure', 'naming'] as const

export type Slot = (typeof SLOTS)[number]

export type SlotUse = {
  readonly nearness: Nearness
  readonly assignment: Solver
  readonly text: TextStrategy
  readonly structure: Matcher
  readonly naming: Matcher
}

export type SlotStage = {
  readonly nearness: Framing
  readonly assignment: never
  readonly text: never
  readonly structure: never
  readonly naming: never
}

export type SlotAfter = {
  readonly nearness: never
  readonly assignment: CoverStage
  readonly text: never
  readonly structure: never
  readonly naming: never
}

type Named = {
  readonly name: string
  readonly does: string
  readonly cites: string | null
}

export type Strategy<S extends Slot> = Named & {
  readonly slot: S
  readonly use: SlotUse[S]
}

export type Stage<S extends Slot> = Named & {
  readonly slot: S
  readonly use: SlotStage[S]
}

export type Completion<S extends Slot> = Named & {
  readonly slot: S
  readonly use: SlotAfter[S]
}

export type Before<S extends Slot> = {readonly how: 'before'; readonly stage: Stage<S>}

export type Blended<S extends Slot> = {readonly how: 'blend'; readonly weight: number; readonly strategy: Strategy<S>}

export type Only<S extends Slot> = {readonly how: 'only'; readonly strategy: Strategy<S>}

export type After<S extends Slot> = {readonly how: 'after'; readonly completion: Completion<S>}

export type Step<S extends Slot> = Before<S> | Blended<S> | Only<S> | After<S>

export type Composed<S extends Slot> = readonly [Step<S>, ...(readonly Step<S>[])]

export type Registered = {readonly [S in Slot]: readonly [Strategy<S>, ...(readonly Strategy<S>[])]}

export type Staged = {readonly [S in Slot]: readonly Stage<S>[]}

export type Completions = {readonly [S in Slot]: readonly Completion<S>[]}

export type Defaults = {readonly [S in Slot]: readonly (Before<S> | After<S>)[]}

export type Listed = {
  readonly slot: Slot
  readonly name: string
  readonly does: string
  readonly cites: string | null
  readonly byDefault: boolean
  readonly stage: boolean
}

export type Strategies = {
  readonly of: <S extends Slot>(slot: S) => readonly Strategy<S>[]
  readonly byDefault: <S extends Slot>(slot: S) => Strategy<S>
  readonly named: <S extends Slot>(slot: S, name: string) => Strategy<S> | null
  readonly readStages: <S extends Slot>(slot: S) => readonly Stage<S>[]
  readonly namedStage: <S extends Slot>(slot: S, name: string) => Stage<S> | null
  readonly readCompletions: <S extends Slot>(slot: S) => readonly Completion<S>[]
  readonly namedCompletion: <S extends Slot>(slot: S, name: string) => Completion<S> | null
  readonly composed: <S extends Slot>(slot: S) => Composed<S>
  readonly listed: readonly Listed[]
}

const FIRST = 0

const ONE_PART = 1

const stageNames = <S extends Slot>(composed: Composed<S>): readonly string[] =>
  composed.flatMap((step) => (step.how === 'before' ? [step.stage.name] : []))

const completionNames = <S extends Slot>(composed: Composed<S>): readonly string[] =>
  composed.flatMap((step) => (step.how === 'after' ? [step.completion.name] : []))

const partNames = <S extends Slot>(composed: Composed<S>): readonly string[] => {
  const parts = composed.flatMap((step) =>
    step.how === 'blend' ? [`${String(step.weight)}*${step.strategy.name}`] : [],
  )
  const only = composed.flatMap((step) => (step.how === 'only' ? [step.strategy.name] : []))
  return [...only, ...parts]
}

export const nameComposition = <S extends Slot>(composed: Composed<S>): string =>
  [...stageNames(composed), partNames(composed).join('+'), ...completionNames(composed)].join('>')

const list = (input: {
  readonly slot: Slot
  readonly registered: readonly Named[]
  readonly chosen: ReadonlySet<string>
  readonly stage: boolean
}): readonly Listed[] =>
  input.registered.map((one) => ({
    slot: input.slot,
    name: one.name,
    does: one.does,
    cites: one.cites,
    byDefault: input.chosen.has(one.name),
    stage: input.stage,
  }))

export const makeStrategies = (input: {
  readonly registered: Registered
  readonly staged: Staged
  readonly completions: Completions
  readonly before: Defaults
}): Strategies => {
  const {registered, staged, completions, before} = input
  const composed = <S extends Slot>(slot: S): Composed<S> => {
    const only: Only<S> = {how: 'only', strategy: registered[slot][FIRST]}
    const staging = before[slot].filter((step) => step.how === 'before')
    const completing = before[slot].filter((step) => step.how === 'after')
    const [head, ...rest] = [...staging, only, ...completing]
    return head === undefined ? [only] : [head, ...rest]
  }
  const chosen = (slot: Slot): ReadonlySet<string> =>
    new Set([...stageNames(composed(slot)), ...completionNames(composed(slot))])
  return {
    of: (slot) => registered[slot],
    byDefault: (slot) => registered[slot][FIRST],
    named: (slot, name) => registered[slot].find((one) => one.name === name) ?? null,
    readStages: (slot) => staged[slot],
    namedStage: (slot, name) => staged[slot].find((one) => one.name === name) ?? null,
    readCompletions: (slot) => completions[slot],
    namedCompletion: (slot, name) => completions[slot].find((one) => one.name === name) ?? null,
    composed,
    listed: SLOTS.flatMap((slot) => [
      ...list({slot, registered: staged[slot], chosen: chosen(slot), stage: true}),
      ...list({slot, registered: completions[slot], chosen: chosen(slot), stage: true}),
      ...list({slot, registered: registered[slot], chosen: new Set([registered[slot][FIRST].name]), stage: false}),
    ]),
  }
}

export type Compositions = {
  readonly nearness: Composed<'nearness'>
  readonly assignment: Composed<'assignment'>
  readonly text: readonly [Only<'text'>]
  readonly structure: readonly [Only<'structure'>]
  readonly naming: readonly [Only<'naming'>]
}

export const defaultCompositions = (strategies: Strategies): Compositions => ({
  nearness: strategies.composed('nearness'),
  assignment: strategies.composed('assignment'),
  text: [{how: 'only', strategy: strategies.byDefault('text')}],
  structure: [{how: 'only', strategy: strategies.byDefault('structure')}],
  naming: [{how: 'only', strategy: strategies.byDefault('naming')}],
})

export const readChosen = (compositions: Compositions): Readonly<Record<Slot, string>> => ({
  nearness: nameComposition(compositions.nearness),
  assignment: nameComposition(compositions.assignment),
  text: nameComposition(compositions.text),
  structure: nameComposition(compositions.structure),
  naming: nameComposition(compositions.naming),
})

export const blendedParts = <S extends Slot>(
  composed: Composed<S>,
): readonly {readonly use: SlotUse[S]; readonly weight: number}[] =>
  composed.flatMap((step) =>
    step.how === 'before' || step.how === 'after'
      ? []
      : [{use: step.strategy.use, weight: step.how === 'blend' ? step.weight : ONE_PART}],
  )

export const readFramings = <S extends Slot>(composed: Composed<S>): readonly SlotStage[S][] =>
  composed.flatMap((step) => (step.how === 'before' ? [step.stage.use] : []))

export const readCovers = <S extends Slot>(composed: Composed<S>): readonly SlotAfter[S][] =>
  composed.flatMap((step) => (step.how === 'after' ? [step.completion.use] : []))
