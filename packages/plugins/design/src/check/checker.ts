import {Cache, Clock, Context, Duration, Effect, Layer, Ref, Schema, Semaphore, SubscriptionRef} from 'effect'
import type {EvlogError} from 'evlog'
import type * as Session from '@conciv/protocol/schema/session'
import {StampMachine} from '../com/stamp-machine.js'
import {designErrors} from '../errors/errors.js'
import type {MachineDriver} from '../machine-driver.js'
import {DesignCache} from '../read/design-cache.js'
import {CheckStore} from '../store/check-store.js'
import {Png, PixelMasks, PixelScore} from '../raster/raster.js'
import {DesignSessionMachine} from '../session/session-machine.js'
import type {Tolerances} from '../tolerances.js'
import {Catalog} from '../catalog/catalog.js'
import {CatalogRoundMachine} from '../catalog/catalog-round-machine.js'
import {ComponentRowsMachine} from '../catalog/component-rows-machine.js'
import {CheckMachine} from './check-machine.js'
import type {ImageMachine} from './image-machine.js'
import {CompileMachine} from './compile-machine.js'
import {DesignPage, type DesignTarget} from './page.js'
import {Log} from '@conciv/backend-plugin-api/effect'

type Driver = MachineDriver<DesignSessionMachine.State, DesignSessionMachine.Event, DesignSessionMachine.Effect>

export type CheckOutcome = {readonly frames: readonly CheckMachine.FrameOutcome[]; readonly routed: boolean}

export interface CheckerShape {
  readonly check: (target: DesignTarget, frames: readonly string[]) => Effect.Effect<CheckOutcome, EvlogError>
  readonly status: (sessionId: Session.Id, frames: readonly string[]) => Effect.Effect<CheckOutcome, EvlogError>
  readonly ended: (sessionId: Session.Id) => Effect.Effect<void>
}

export const Checker = Context.Service<CheckerShape>('@conciv/plugin-design/Checker')

type Result = CheckMachine.Result

const NONE: Result = {type: 'none'}

function eventResult(event: CheckMachine.CheckEvent): Result {
  return {type: 'event', event}
}

type CompileDriver = MachineDriver<CompileMachine.CompileState, CompileMachine.CompileEvent, never>

export const checkerLayer = (input: {
  readonly session: Driver
  readonly compile: CompileDriver
  readonly keys: Ref.Ref<StampMachine.KeyFiles>
  readonly catalogSettings: CatalogRoundMachine.CatalogSettings
  readonly rules: Tolerances
}) =>
  Layer.effect(Checker)(
    Effect.gen(function* () {
      const {session, rules} = input
      const cache = yield* DesignCache
      const page = yield* DesignPage
      const png = yield* Png
      const score = yield* PixelScore
      const masks = yield* PixelMasks
      const store = yield* CheckStore
      const catalog = yield* Catalog
      const locks = yield* Cache.make({
        capacity: Number.MAX_SAFE_INTEGER,
        lookup: (_setKey: string) => Semaphore.make(1),
      })

      const opened = (sessionId: Session.Id, frames: readonly string[]) =>
        Effect.gen(function* () {
          const gate = DesignSessionMachine.gateCheck(yield* SubscriptionRef.get(session.state), sessionId, frames)
          if (gate.type === 'empty') return yield* Effect.fail(designErrors.NO_TARGET())
          if (gate.type === 'unread')
            return yield* Effect.fail(designErrors.NOT_READ({frames: gate.missing.join(', ')}))
          return gate
        })

      const untilQuiet = (window: {
        readonly startedAt: number
        readonly quiet: number
        readonly wait: number
      }): Effect.Effect<void> =>
        Effect.flatMap(
          Effect.all([Clock.currentTimeMillis, SubscriptionRef.get(input.compile.state)]),
          ([now, compile]) => {
            const step = CompileMachine.settleStep({...window, now, lastUpdateAt: compile.lastUpdateAt})
            return step.type === 'quiet'
              ? Effect.void
              : Effect.andThen(
                  Effect.sleep(Duration.millis(step.ms)),
                  Effect.suspend(() => untilQuiet(window)),
                )
          },
        )

      const loadDesign = (designId: string) =>
        Effect.flatMap(cache.version(designId), (found) =>
          found === null ? Effect.fail(designErrors.NO_TARGET()) : Effect.succeed(found),
        )

      const decodeShot = (shot: string) =>
        Schema.decodeUnknownEffect(Schema.Uint8ArrayFromBase64)(shot).pipe(
          Effect.mapError(() => designErrors.RASTER({detail: 'the page screenshot is not base64'})),
          Effect.flatMap(png.decode),
        )

      const catalogData = (sessionId: Session.Id) =>
        catalog.walking
          ? Effect.map(
              Effect.all([
                catalog.list({live: [], hidden: false}),
                catalog.list({live: [], hidden: true}),
                catalog.tokens,
                store.read('node_components', sessionId),
              ]),
              ([ranked, walked, tokens, stored]): CatalogRoundMachine.CatalogData => ({ranked, walked, tokens, stored}),
            )
          : Effect.succeed(CatalogRoundMachine.NO_CATALOG)

      const sources = Effect.map(Ref.get(input.keys), StampMachine.keySources)

      const decodeOptional = (shot: string | null) =>
        shot === null
          ? Effect.succeed(null)
          : decodeShot(shot).pipe(
              Effect.catch((failure) =>
                Effect.as(Log.warn('design dropped an image it cannot decode', {cause: failure}), null),
              ),
            )

      const performImage = (
        target: DesignTarget,
        effect: ImageMachine.ImageEffect,
      ): Effect.Effect<ImageMachine.ImageEvent, EvlogError> => {
        switch (effect.type) {
          case 'pictures':
            return Effect.map(
              page.pictures(target, {pictures: effect.pictures}).pipe(
                Effect.flatMap((answer) =>
                  Effect.forEach(effect.pictures, (picture, index) =>
                    Effect.map(
                      decodeOptional(answer.pictures[index]?.image ?? null),
                      (bitmap) => [picture.key, bitmap] as const,
                    ),
                  ),
                ),
                Effect.catch((failure) =>
                  Effect.as(
                    Log.warn('design could not load the page pictures, image rows use the screen', {cause: failure}),
                    effect.pictures.map((picture) => [picture.key, null] as const),
                  ),
                ),
              ),
              (loaded) => ({type: 'pictures', loaded: Object.fromEntries(loaded)}),
            )
          case 'diff':
            return Effect.map(
              Effect.forEach(effect.pairs, (pair) =>
                Effect.map(masks.compare(pair.a, pair.b), (compared) => [pair.key, compared.mask] as const),
              ),
              (found) => ({type: 'diffed', masks: Object.fromEntries(found)}),
            )
          case 'shots':
            return Effect.map(
              page.shots(target, effect.input).pipe(
                Effect.flatMap((answer) =>
                  Effect.forEach(effect.input.nodes, (_node, index): Effect.Effect<ImageMachine.Taken> => {
                    const taken = answer.shots[index]
                    if (taken === undefined || taken.shot === null)
                      return Effect.succeed({type: 'failed', error: taken?.error ?? 'no image'})
                    const {shot} = taken
                    return Effect.all([decodeShot(shot.image), decodeOptional(shot.reference)]).pipe(
                      Effect.map(([image, reference]): ImageMachine.Taken => ({type: 'shot', image, reference})),
                      Effect.catch((failure) => Effect.succeed({type: 'failed', error: failure.message} as const)),
                    )
                  }),
                ),
                Effect.catch((failure) =>
                  Effect.succeed(
                    effect.input.nodes.map((): ImageMachine.Taken => ({type: 'failed', error: failure.message})),
                  ),
                ),
              ),
              (taken) => ({type: 'shots', taken}),
            )
        }
      }

      const perform = (
        target: DesignTarget,
        setKey: string,
        effect: CheckMachine.CheckEffect,
      ): Effect.Effect<Result, EvlogError> => {
        const {sessionId} = target
        switch (effect.type) {
          case 'load':
            return Effect.map(
              Effect.all([loadDesign(effect.designId), catalogData(sessionId)]),
              ([{design, image}, data]) => eventResult({type: 'loaded', design, image, catalog: data}),
            )
          case 'resolve':
            return Effect.map(
              Effect.forEach(effect.lookups, (lookup) =>
                Effect.map(
                  catalog.resolves(lookup.from, lookup.specifier).pipe(
                    Effect.catch((failure) =>
                      Effect.as(
                        Log.warn('design could not resolve a module', {
                          specifier: lookup.specifier,
                          from: lookup.from,
                          cause: failure,
                        }),
                        false,
                      ),
                    ),
                  ),
                  (found) => [ComponentRowsMachine.lookupKey(lookup), found] as const,
                ),
              ),
              (found) => eventResult({type: 'resolved', resolved: Object.fromEntries(found)}),
            )
          case 'settle':
            return Effect.gen(function* () {
              const startedAt = yield* Clock.currentTimeMillis
              const before = (yield* SubscriptionRef.get(input.compile.state)).updates
              yield* untilQuiet({startedAt, quiet: effect.quiet, wait: effect.wait})
              const compile = yield* SubscriptionRef.get(input.compile.state)
              if (compile.updates !== before) yield* page.settle(target, effect.quiet)
              return eventResult({
                type: 'settled',
                compile: compile.failed,
                updates: compile.updates,
                lastUpdateAt: compile.lastUpdateAt,
              })
            })
          case 'measure':
            return Effect.map(
              Effect.all([page.measure(target, effect.input), sources, Clock.currentTimeMillis]),
              ([measured, found, at]) => eventResult({type: 'measured', measured, sources: found, at}),
            )
          case 'measure.widths':
            return Effect.map(
              Effect.all([
                Effect.forEach(effect.inputs, (each) =>
                  Effect.map(page.measure(target, each), (measured) => ({width: each.width, measured})),
                ),
                sources,
              ]),
              ([others, found]) => eventResult({type: 'widths.measured', others, sources: found}),
            )
          case 'confirm':
            return Effect.map(SubscriptionRef.get(input.compile.state), (compile) =>
              eventResult({type: 'confirmed', updates: compile.updates}),
            )
          case 'decode':
            return Effect.map(Effect.all([png.decode(effect.image), decodeShot(effect.shot)]), ([design, live]) =>
              eventResult({type: 'decoded', design, live}),
            )
          case 'image':
            return Effect.map(performImage(target, effect.effect), (event) => eventResult({type: 'image', event}))
          case 'compare':
            return Effect.map(
              Effect.all([
                score.compare(effect.live, effect.design),
                effect.before === null ? Effect.succeed(null) : masks.compare(effect.live, effect.before),
              ]),
              ([pixels, changed]) => eventResult({type: 'compared', pixels, changed}),
            )
          case 'persist':
            return Effect.as(
              session.dispatch({type: 'frame.checked', sessionId, setKey, frame: effect.frame, check: effect.check}),
              NONE,
            )
          case 'log':
            return Effect.as(
              Effect.flatMap(Clock.currentTimeMillis, (at) =>
                store.write({session: sessionId, frames: setKey, at, records: effect.records}),
              ),
              NONE,
            )
          case 'reply':
            return Effect.succeed({type: 'reply', outcome: effect.outcome})
          case 'fail':
            return Effect.fail(designErrors.EDITED_WHILE_MEASURING())
        }
      }

      const runFrame = (
        target: DesignTarget,
        setKey: string,
        step: CheckMachine.Step,
      ): Effect.Effect<CheckMachine.FrameOutcome, EvlogError> =>
        Effect.gen(function* () {
          const results = yield* Effect.forEach(step.effects, (effect) => perform(target, setKey, effect))
          const next = CheckMachine.readResults(results)
          if (next.type === 'reply') return next.outcome
          if (next.type === 'stuck')
            return yield* Effect.fail(
              designErrors.PAGE({
                detail: `the check stopped without a reply at ${step.state.step} after ${step.effects.map((each) => each.type).join(', ') || 'no effect'}`,
              }),
            )
          return yield* runFrame(target, setKey, CheckMachine.checkTransition(step.state, next.event))
        })

      const check = (target: DesignTarget, frames: readonly string[]) =>
        Effect.gen(function* () {
          const gate = yield* opened(target.sessionId, frames)
          const lock = yield* Cache.get(locks, `${target.sessionId}/${gate.setKey}`)
          return yield* checkSet(target, gate).pipe(lock.withPermits(1))
        })

      const checkSet = (
        target: DesignTarget,
        gate: Extract<DesignSessionMachine.CheckGate, {readonly type: 'ready'}>,
      ) =>
        Effect.gen(function* () {
          const {sessionId} = target
          yield* session.dispatch({type: 'set.opened', sessionId, setKey: gate.setKey, memory: gate.memory})
          const variants = CheckMachine.variantWidths(gate.frames)
          const outcomes = yield* Effect.forEach(gate.frames, (frame) =>
            Effect.gen(function* () {
              const state = yield* SubscriptionRef.get(session.state)
              const memory = DesignSessionMachine.frameCheck(state, sessionId, gate.setKey, frame.key)
              const at = yield* Clock.currentTimeMillis
              return yield* runFrame(
                target,
                gate.setKey,
                CheckMachine.start({
                  setKey: gate.setKey,
                  catalogSettings: input.catalogSettings,
                  frame,
                  memory,
                  variants,
                  at,
                  rules,
                }),
              )
            }),
          )
          return {frames: outcomes, routed: CheckMachine.routed(gate.frames)} satisfies CheckOutcome
        })

      const status = (sessionId: Session.Id, frames: readonly string[]) =>
        Effect.gen(function* () {
          const gate = yield* opened(sessionId, frames)
          const outcomes = yield* Effect.forEach(gate.frames, (frame) =>
            Effect.map(loadDesign(frame.designId), ({design}) =>
              CheckMachine.statusOutcome(frame, design, gate.memory.checks[frame.key]?.rounds ?? [], rules),
            ),
          )
          return {frames: outcomes, routed: CheckMachine.routed(gate.frames)} satisfies CheckOutcome
        })

      const ended = (sessionId: Session.Id) =>
        Effect.andThen(
          session.dispatch({type: 'ended', sessionId}),
          Effect.flatMap(Cache.keys(locks), (keys) =>
            Effect.forEach(
              [...keys].filter((key) => key.startsWith(`${sessionId}/`)),
              (key) => Cache.invalidate(locks, key),
              {discard: true},
            ),
          ),
        )

      return {check, status, ended} satisfies CheckerShape
    }),
  )
