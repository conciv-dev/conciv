import {Log} from '@internal/log'
import * as State from '../state.js'
import type {EvlogError} from 'evlog'
import type * as Plugin from '@conciv/backend-plugin-api/effect/plugin'
import {catalogError, causeFrom, pluginHostErrors} from '@conciv/errors'
import {Cause, Effect, type Latch, Option, PubSub, Schema, Stream} from 'effect'
import type {BundlerCode, BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'
import type {BundlerHook, BundlerRegistration, BundlerRegistry, TransformedCode} from './service.js'

export const INSTALL = 'conciv:install'

const INSTALL_DEADLINE = 5000

const BARE_SPECIFIER = /(?:^|\n)\s*(?:import|export)[^'"\n]*['"]([^'"./][^'"]*)['"]/u

function bareSpecifier(source: string): string | null {
  const found = BARE_SPECIFIER.exec(source)?.[1]
  return found === undefined || /^[a-z][a-z0-9+.-]*:/iu.test(found) ? null : found
}

const hookField = <Hook>() =>
  Schema.optional(Schema.declare<Hook>((input): input is Hook => typeof input === 'function'))
const BundlerPart = Schema.Struct({
  transform: hookField<NonNullable<BundlerHooks['transform']>>(),
  resolveId: hookField<NonNullable<BundlerHooks['resolveId']>>(),
  load: hookField<NonNullable<BundlerHooks['load']>>(),
})

function decodeBundlerPart(part: unknown, plugin: string): typeof BundlerPart.Type {
  return Option.getOrThrowWith(Schema.decodeUnknownOption(BundlerPart)(part), () =>
    pluginHostErrors.BUNDLER_HOOKS_INVALID({plugin}),
  )
}

const decodeBundlerOptions = Schema.decodeUnknownSync(
  Schema.Struct({enforce: Schema.optional(Schema.Literals(['pre', 'post']))}),
)

export function bundlerTransform(
  register: State.Transform<BundlerRegistry>,
  plugin: string,
): Plugin.Context['bundler']['transform'] {
  return (callback) =>
    register((editor) =>
      callback({
        add: (part, options = {}) => {
          const {enforce} = decodeBundlerOptions(options)
          editor.add({
            plugin,
            hooks: decodeBundlerPart(part, plugin),
            order: enforce === 'pre' ? -1 : enforce === 'post' ? 1 : 0,
          })
        },
      }),
    )
}

export const makeBundler = Effect.fnUntraced(function* (ready: Latch.Latch) {
  const bundlerChanges = yield* Effect.acquireRelease(PubSub.unbounded<void>(), (pubsub) => PubSub.shutdown(pubsub))
  const bundler = State.create<BundlerRegistration[], BundlerRegistry>({
    name: 'bundler',
    initial: () => [],
    notify: () => PubSub.publish(bundlerChanges, undefined).pipe(Effect.asVoid),
    editor: (registrations) => ({
      add: (registration) => {
        registrations.push(registration)
        registrations.sort((a, b) => a.order - b.order)
      },
    }),
  })
  const transform = Effect.fn('Plugin.transform')(function* (code: string, id: string) {
    yield* ready.await
    const chain = yield* Effect.reduce(
      bundler.get(),
      (): TransformChain => ({result: undefined, changes: 0}),
      (done: TransformChain, registration) => {
        const hook = registration.hooks.transform
        if (hook === undefined) return Effect.succeed(done)
        return runHook('transform', registration.plugin, id, () => hook(done.result?.code ?? code, id)).pipe(
          Effect.map((answer) => {
            const next = readCode(answer)
            return next === undefined ? done : {result: next, changes: done.changes + 1}
          }),
        )
      },
    )
    if (chain.result === undefined) return null
    return chain.changes === 1 ? chain.result : {code: chain.result.code}
  })
  const resolveId = Effect.fn('Plugin.resolveId')(function* (id: string, importer: string | undefined) {
    yield* ready.await
    return yield* firstAnswer(bundler.get(), (registration) => {
      const hook = registration.hooks.resolveId
      return hook === undefined
        ? Effect.succeed(null)
        : runHook('resolveId', registration.plugin, id, () => hook(id, importer))
    })
  })
  const loadModule = Effect.fn('Plugin.loadModule')(function* (id: string) {
    yield* ready.await
    return yield* firstAnswer(bundler.get(), (registration) => {
      const hook = registration.hooks.load
      return hook === undefined
        ? Effect.succeed(null)
        : runHook('load', registration.plugin, id, () => hook(id)).pipe(Effect.map(readCode))
    })
  })
  const installs = Effect.fn('Plugin.installs')(function* () {
    yield* ready.await
    const answered = yield* Effect.forEach(bundler.get(), (registration) => {
      const hook = registration.hooks.load
      if (hook === undefined) return Effect.succeed(null)
      return runHook('load', registration.plugin, INSTALL, () => hook(INSTALL)).pipe(
        Effect.flatMap((answer) => {
          const code = readCode(answer)
          if (code === undefined) return Effect.succeed(null)
          const bare = bareSpecifier(code.code)
          if (bare === null) return Effect.succeed({plugin: registration.plugin, source: code.code})
          return Log.warn('a plugin put a module in the page that imports a name the page cannot resolve', {
            plugin: registration.plugin,
            specifier: bare,
          }).pipe(Effect.as({plugin: registration.plugin, source: code.code}))
        }),
        Effect.timeoutOption(INSTALL_DEADLINE),
        Effect.flatMap((settled) =>
          Option.isSome(settled)
            ? Effect.succeed(settled.value)
            : Log.warn('a plugin took too long to give the module it puts in the page', {
                plugin: registration.plugin,
                afterMs: INSTALL_DEADLINE,
              }).pipe(Effect.as(null)),
        ),
        Effect.catchCause((cause) =>
          Log.warn('a plugin could not give the module it puts in the page', {
            plugin: registration.plugin,
            cause,
          }).pipe(Effect.as(null)),
        ),
      )
    })
    const giving = answered.filter((entry) => entry !== null)
    yield* Log.debug('the plugins that put a module in the page', {
      plugins: giving.map((entry) => entry.plugin),
      asked: answered.length,
    })
    return giving
  })
  return {
    register: bundler.transform,
    transform,
    resolveId,
    loadModule,
    installs,
    bundlerChanges: Stream.fromPubSub(bundlerChanges),
  }
})

type TransformChain = {readonly result: TransformedCode | undefined; readonly changes: number}

function readCode(answer: BundlerCode): TransformedCode | undefined {
  if (answer === null || answer === undefined) return undefined
  return typeof answer === 'string' ? {code: answer} : answer
}

function runHook<Answer>(hook: BundlerHook, plugin: string, module: string, run: () => Effect.Effect<Answer, unknown>) {
  return Effect.suspend(run).pipe(
    Effect.catchCause((cause) => {
      const failure = Cause.squash(cause)
      const known = catalogError(failure)
      if (known) return Effect.fail(known)
      const reason = failure instanceof Error ? failure.message : String(failure)
      return Effect.fail(
        pluginHostErrors.BUNDLER_HOOK_FAILED({
          hook,
          plugin,
          module,
          reason,
          ...causeFrom(failure),
        }),
      )
    }),
  )
}

function firstAnswer<Answer>(
  registrations: readonly BundlerRegistration[],
  ask: (registration: BundlerRegistration) => Effect.Effect<Answer | null | undefined, EvlogError>,
) {
  return Effect.reduce(
    registrations,
    (): Answer | null => null,
    (found, registration) =>
      found === null ? ask(registration).pipe(Effect.map((answer) => answer ?? null)) : Effect.succeed(found),
  )
}
