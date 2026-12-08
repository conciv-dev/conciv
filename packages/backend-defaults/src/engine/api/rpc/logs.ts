import {handlerGen} from '@orpc/effect'
import {getEvlogLogger} from '@orpc/evlog'
import type {ContractedRouter} from '@orpc/server'
import {Clock, Effect, Stream} from 'effect'
import type {contract} from '@conciv/protocol'
import {clientEventFields} from '@internal/logs-query/client-event'
import * as Logs from '@internal/logs-query/logs'
import * as LogSettings from '../../../util/observability/log-settings.js'
import * as LogStore from '../../../util/observability/log-store.js'
import {os, type EngineRpcContext} from './mount.js'
import {relayEvents} from './relay-events.js'

export function logsRouter(): ContractedRouter<typeof contract.logs, EngineRpcContext> {
  return {
    level: os.logs.level.handler(
      handlerGen(function* ({signal}) {
        const changes = yield* Stream.toAsyncIterableEffect(
          Stream.unwrap(
            Effect.gen(function* () {
              const settings = yield* LogSettings.Service
              const store = yield* LogStore.Service
              return settings.changes.pipe(
                Stream.mapEffect((current) => store.dropped.pipe(Effect.map((dropped) => ({...current, dropped})))),
              )
            }),
          ),
        )
        return relayEvents(changes[Symbol.asyncIterator](), signal)
      }),
    ),
    write: os.logs.write.handler(
      handlerGen(function* ({input, context}) {
        const now = yield* Clock.currentTimeMillis
        const settings = yield* LogSettings.Service
        input.events.forEach((event) => settings.log(event.level, clientEventFields(event, now)))
        yield* (yield* LogStore.Service).flush
        getEvlogLogger(context)?.discard()
        return {ok: true as const}
      }),
    ),
    query: os.logs.query.handler(
      handlerGen(function* ({input}) {
        return yield* LogStore.queryStored(yield* LogStore.Service, yield* LogSettings.Service, input)
      }),
    ),
    attributes: os.logs.attributes.handler(
      handlerGen(function* ({input}) {
        return yield* LogStore.Service.use((store) => store.attributes(input))
      }),
    ),
    tail: os.logs.tail.handler(
      handlerGen(function* ({input, signal}) {
        const matches = yield* Logs.tail(input)
        const store = yield* LogStore.Service
        const rows = yield* Stream.toAsyncIterableEffect(store.tail.pipe(Stream.filter(matches)))
        return relayEvents(rows[Symbol.asyncIterator](), signal)
      }),
    ),
    cleanup: os.logs.cleanup.handler(
      handlerGen(function* () {
        return yield* LogStore.Service.use((store) => store.cleanup)
      }),
    ),
  }
}
