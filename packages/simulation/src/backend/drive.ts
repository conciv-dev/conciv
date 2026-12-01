import {Deferred, Effect, type Scope} from 'effect'
import {define as definePlugin, type Plugin} from '@conciv/backend-plugin-api/effect/plugin'
import {WidgetDrive, type WidgetOutcome} from '@conciv/protocol/simulation'
import * as SimulationControlServer from '../control-server.js'
import * as SimulatedProvider from './simulated-provider.js'
import {makeUiRouter, type Ask} from './simulated-ui.js'

export type DriveOptions = {readonly endpoint: string; readonly version: string}

export type Drive = {readonly provider: SimulatedProvider.Interface; readonly plugin: Plugin}

export const drive = (options: DriveOptions): Effect.Effect<Drive, Error, Scope.Scope> =>
  Effect.gen(function* () {
    const backend = yield* SimulatedProvider.makeBackend(options.version)
    const server = yield* SimulationControlServer.start({
      endpoint: new URL(options.endpoint),
      label: 'conciv drive backend websocket',
      router: backend.router,
      close: backend.close,
    })
    yield* Effect.sync(() => process.stderr.write(`conciv drive backend websocket: ${server.url}\n`))
    return {provider: backend.provider, plugin: backend.plugin}
  })

export type WidgetDriveOptions = {readonly endpoint: string; readonly version: string}

export function widgetDrivePlugin(options: WidgetDriveOptions): Plugin {
  return definePlugin({
    id: WidgetDrive.id,
    effect: (ctx) =>
      Effect.gen(function* () {
        const pending = new Map<string, Deferred.Deferred<WidgetOutcome>>()
        const registration = yield* ctx.rpc.register(WidgetDrive, {
          result: (input) =>
            Effect.suspend(() => {
              const waiting = pending.get(input.requestId)
              return waiting === undefined ? Effect.void : Deferred.succeed(waiting, input.outcome).pipe(Effect.asVoid)
            }),
        })
        const ask: Ask = (request) => {
          const requestId = crypto.randomUUID()
          return Effect.acquireUseRelease(
            Deferred.make<WidgetOutcome>().pipe(
              Effect.tap((answer) => Effect.sync(() => pending.set(requestId, answer))),
            ),
            (answer) =>
              registration.events.emit('call', {requestId, request}).pipe(Effect.andThen(Deferred.await(answer))),
            () => Effect.sync(() => pending.delete(requestId)),
          )
        }
        const server = yield* SimulationControlServer.start({
          endpoint: new URL(options.endpoint),
          label: 'conciv drive ui websocket',
          router: makeUiRouter(ask, options.version),
          close: () => Effect.void,
        })
        yield* Effect.sync(() => process.stderr.write(`conciv drive ui websocket: ${server.url}\n`))
      }).pipe(Effect.catch((error) => Effect.logError('conciv drive ui websocket did not start', error))),
  })
}
