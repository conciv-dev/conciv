import type {Plugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import type {LogSettingsInterface} from '@internal/log/server'
import {Clock, Context, Effect, FileSystem, Path, Scope} from 'effect'
import {ChildProcessSpawner} from 'effect/process'
import * as PluginHost from './host.js'

export type Input = {
  readonly plugin: Plugin<Services, Error>
  readonly list: Parameters<typeof PluginHost.make>[0]['list']
  readonly bundler: Parameters<typeof PluginHost.make>[0]['bundler']
  readonly scope: Scope.Scope
  readonly logs: (context: Context.Context<never>, owner: string) => Context.Context<LogSettingsInterface>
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
        Context.merge(input.logs(context, input.plugin.id)),
        Context.add(Clock.Clock, Context.get(context, Clock.Clock)),
      ),
    ),
  )
})

export type Requirements = Effect.Services<ReturnType<typeof activate>>
