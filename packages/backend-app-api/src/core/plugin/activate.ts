import type {Plugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import {Clock, Context, Effect, FileSystem, Logger, Path, References, Scope} from 'effect'
import {ChildProcessSpawner} from 'effect/process'
import * as PluginHost from './host.js'

export type Input = {
  readonly plugin: Plugin<Services, Error>
  readonly list: Parameters<typeof PluginHost.make>[0]['list']
  readonly bundler: Parameters<typeof PluginHost.make>[0]['bundler']
  readonly scope: Scope.Scope
}

export const activate = Effect.fnUntraced(function* (input: Input) {
  const host = yield* Effect.context<Effect.Services<ReturnType<typeof PluginHost.make>>>()
  const platform = Context.make(FileSystem.FileSystem, yield* FileSystem.FileSystem).pipe(
    Context.add(Path.Path, yield* Path.Path),
    Context.add(ChildProcessSpawner.ChildProcessSpawner, yield* ChildProcessSpawner.ChildProcessSpawner),
  )
  return yield* PluginHost.make({list: input.list, bundler: input.bundler}, input.plugin.id).pipe(
    Effect.provideContext(host),
    Effect.flatMap((context) => input.plugin.effect(context)),
    Effect.updateContext((context: Context.Context<never>) =>
      Context.make(Scope.Scope, input.scope).pipe(
        Context.merge(platform),
        Context.add(Logger.CurrentLoggers, Context.get(context, Logger.CurrentLoggers)),
        Context.add(References.MinimumLogLevel, Context.get(context, References.MinimumLogLevel)),
        Context.add(Clock.Clock, Context.get(context, Clock.Clock)),
      ),
    ),
  )
})

export type Requirements = Effect.Services<ReturnType<typeof activate>>
