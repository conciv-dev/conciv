import {Effect, Layer, Stream} from 'effect'
import {z} from 'zod'
import {Plugin} from '@conciv/backend-plugin-api/effect'
import {makeDevtoolsButtons} from './devtools-buttons.js'
import {devtoolsHooks} from './devtools.js'
import {diagnosticsLayer} from './diagnostics.js'
import {causeFrom, tanstackErrors} from './errors/errors.js'
import {Definition} from './rpc.js'
import {serverFnTraceLayer} from './serverfn-trace.js'
import {capabilities, register} from './tools.js'

const Options = z.object({bundlerWaitMs: z.number().int().positive().default(10_000)})

function failureMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function readOptions(input: unknown) {
  const parsed = Options.safeParse(input)
  if (parsed.success) return Effect.succeed(parsed.data)
  const detail = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
  return Effect.fail(tanstackErrors.INVALID_OPTIONS({detail}))
}

export default Plugin.define({
  id: 'tanstack',
  effect: (ctx) =>
    Effect.gen(function* () {
      const options = yield* readOptions(ctx.options)
      const rings = yield* Layer.build(Layer.mergeAll(diagnosticsLayer, serverFnTraceLayer))
      const tanstack = yield* capabilities(ctx, ctx.location.directory, options).pipe(Effect.provide(rings))
      const buttons = yield* makeDevtoolsButtons(ctx.storage, ctx.location.directory)
      const registration = yield* ctx.rpc
        .register(Definition, {
          buildErrors: (_input, call) =>
            tanstack
              .buildErrors()
              .pipe(Effect.mapError((failure) => call.error('BUNDLER_UNAVAILABLE', failure.message, {}))),
          routeManifest: (_input, call) =>
            tanstack
              .routeManifest()
              .pipe(Effect.mapError((failure) => call.error('MANIFEST_UNREADABLE', failure.message, {}))),
          serverFnTrace: ({count}) => tanstack.serverFnTrace(count),
          devtools: () => tanstack.devtools(),
          devtoolsButtons: () => buttons.read,
          setDevtoolsButtons: (input) => buttons.write(input),
        })
        .pipe(
          Effect.mapError((cause) =>
            tanstackErrors.RPC_REGISTER_FAILED({
              detail: failureMessage(cause),
              ...causeFrom(cause),
            }),
          ),
        )
      yield* Stream.fromQueue(buttons.changes).pipe(
        Stream.runForEach((change) =>
          registration.events
            .emit('devtoolsButtons', change)
            .pipe(
              Effect.catchCause((cause) => Effect.logError('tanstack: a devtools buttons change was not sent', cause)),
            ),
        ),
        Effect.forkScoped({startImmediately: true}),
      )
      yield* register(ctx, tanstack)
      yield* ctx.bundler.transform((editor) => editor.add(devtoolsHooks((spec) => ctx.bundler.resolve(spec))))
    }),
})
