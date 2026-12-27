import {Effect} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import {
  defaultCompositions,
  type Composed,
  type Compositions,
  type Only,
  type Slot,
  type Step,
  type Strategies,
} from './strategies.js'

const StepSchema = z.union([
  z.strictObject({before: z.string().min(1)}),
  z.strictObject({after: z.string().min(1)}),
  z.strictObject({blend: z.string().min(1), weight: z.number().positive()}),
  z.strictObject({use: z.string().min(1)}),
])

const SlotSchema = z.array(StepSchema).nonempty()

const PairingSchema = z.strictObject({
  nearness: SlotSchema.optional(),
  assignment: SlotSchema.optional(),
  text: SlotSchema.optional(),
  structure: SlotSchema.optional(),
  naming: SlotSchema.optional(),
})

const PairingOptionsSchema = z.looseObject({pairing: PairingSchema.optional()})

type ConfiguredStep = z.infer<typeof StepSchema>

export type ConfiguredPairing = z.infer<typeof PairingSchema>

const readDetail = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const readConfigured = (options: unknown): ConfiguredPairing =>
  PairingSchema.parse(PairingOptionsSchema.parse(options ?? {}).pairing ?? {})

const ONE_STRATEGY = 1

const refuse = (slot: Slot, detail: string) => designErrors.COMPOSITION_REFUSED({slot, detail})

export const pairingOptions = (options: unknown): Effect.Effect<ConfiguredPairing, DesignError> =>
  Effect.try({
    try: () => readConfigured(options),
    catch: (cause) => refuse('nearness', readDetail(cause)),
  })

const readStep = <S extends Slot>(input: {
  readonly slot: S
  readonly strategies: Strategies
  readonly step: ConfiguredStep
}): Effect.Effect<Step<S>, DesignError> => {
  const {slot, strategies, step} = input
  if ('before' in step) {
    const stage = strategies.namedStage(slot, step.before)
    return stage === null
      ? Effect.fail(refuse(slot, `no stage named ${step.before} is registered`))
      : Effect.succeed({how: 'before', stage})
  }
  if ('after' in step) {
    const completion = strategies.namedCompletion(slot, step.after)
    return completion === null
      ? Effect.fail(refuse(slot, `no completion named ${step.after} is registered`))
      : Effect.succeed({how: 'after', completion})
  }
  const name = 'blend' in step ? step.blend : step.use
  const strategy = strategies.named(slot, name)
  if (strategy === null) return Effect.fail(refuse(slot, `no strategy named ${name} is registered`))
  return Effect.succeed('blend' in step ? {how: 'blend', weight: step.weight, strategy} : {how: 'only', strategy})
}

const readComposed = <S extends Slot>(input: {
  readonly slot: S
  readonly strategies: Strategies
  readonly steps: readonly ConfiguredStep[]
}): Effect.Effect<Composed<S>, DesignError> =>
  Effect.gen(function* read() {
    const [first, ...rest] = yield* Effect.forEach(input.steps, (step) =>
      readStep({slot: input.slot, strategies: input.strategies, step}),
    )
    if (first === undefined) return yield* Effect.fail(refuse(input.slot, 'the composition is empty'))
    const composed: Composed<S> = [first, ...rest]
    if (composed.every((step) => step.how === 'before' || step.how === 'after'))
      return yield* Effect.fail(refuse(input.slot, 'the composition names stages but nothing to score with'))
    const blends = composed.filter((step) => step.how === 'blend').length
    const onlys = composed.filter((step) => step.how === 'only').length
    if (blends > 0 && onlys > 0)
      return yield* Effect.fail(refuse(input.slot, 'a composition is either one exclusive choice or a blend, not both'))
    if (onlys > 1) return yield* Effect.fail(refuse(input.slot, 'an exclusive choice names one strategy'))
    return composed
  })

const readSingle = <S extends Slot>(input: {
  readonly slot: S
  readonly strategies: Strategies
  readonly steps: readonly ConfiguredStep[] | undefined
  readonly kept: readonly [Only<S>]
}): Effect.Effect<readonly [Only<S>], DesignError> =>
  Effect.gen(function* read() {
    if (input.steps === undefined) return input.kept
    const composed = yield* readComposed({slot: input.slot, strategies: input.strategies, steps: input.steps})
    const [step] = composed
    if (composed.length > 1 || step.how !== 'only')
      return yield* Effect.fail(
        refuse(input.slot, 'this slot takes one strategy, because nothing stages or blends what it holds'),
      )
    return [step]
  })

const readCompleted = <S extends Slot>(input: {
  readonly slot: S
  readonly strategies: Strategies
  readonly steps: readonly ConfiguredStep[] | undefined
  readonly kept: Composed<S>
}): Effect.Effect<Composed<S>, DesignError> =>
  Effect.gen(function* read() {
    if (input.steps === undefined) return input.kept
    const composed = yield* readComposed({slot: input.slot, strategies: input.strategies, steps: input.steps})
    if (composed.some((step) => step.how === 'before'))
      return yield* Effect.fail(refuse(input.slot, 'nothing stages this slot, it is completed after it has solved'))
    if (composed.filter((step) => step.how === 'only').length !== ONE_STRATEGY)
      return yield* Effect.fail(
        refuse(input.slot, 'this slot takes one strategy, because nothing blends what it holds'),
      )
    return composed
  })

export const compositionsFrom = (input: {
  readonly strategies: Strategies
  readonly configured: ConfiguredPairing
}): Effect.Effect<Compositions, DesignError> =>
  Effect.gen(function* read() {
    const {strategies, configured} = input
    const kept = defaultCompositions(strategies)
    return {
      nearness:
        configured.nearness === undefined
          ? kept.nearness
          : yield* readComposed({slot: 'nearness', strategies, steps: configured.nearness}),
      assignment: yield* readCompleted({
        slot: 'assignment',
        strategies,
        steps: configured.assignment,
        kept: kept.assignment,
      }),
      text: yield* readSingle({slot: 'text', strategies, steps: configured.text, kept: kept.text}),
      structure: yield* readSingle({slot: 'structure', strategies, steps: configured.structure, kept: kept.structure}),
      naming: yield* readSingle({slot: 'naming', strategies, steps: configured.naming, kept: kept.naming}),
    }
  })
