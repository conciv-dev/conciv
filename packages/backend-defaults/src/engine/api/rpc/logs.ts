import {handlerGen} from '@orpc/effect'
import type {ContractedRouter} from '@orpc/server'
import {Context, Effect, Stream} from 'effect'
import {EvlogLogger} from 'evlog/effect'
import type {ClientLogEvent, contract} from '@conciv/protocol'
import {keptAtLevel} from '@internal/logs-query/client-event'
import * as Logs from '@internal/logs-query/logs'
import * as LogLevel from '../../../util/observability/log-level.js'
import * as LogStore from '../../../util/observability/log-store.js'
import {logAtLevel} from '../../../util/observability/host-sink.js'
import {redactLogFields} from '../../../util/observability/redact.js'
import {os, type EngineRpcContext} from './mount.js'
import {relayEvents} from './relay-events.js'

export function logsRouter(): ContractedRouter<typeof contract.logs, EngineRpcContext> {
  return {
    level: os.logs.level.handler(
      handlerGen(function* ({signal}) {
        const changes = yield* Stream.toAsyncIterableEffect(
          Stream.unwrap(
            Effect.gen(function* () {
              const levels = yield* LogLevel.Service
              const store = yield* LogStore.Service
              return levels.changes.pipe(
                Stream.mapEffect((current) => store.dropped.pipe(Effect.map((dropped) => ({...current, dropped})))),
              )
            }),
          ),
        )
        return relayEvents(changes[Symbol.asyncIterator](), signal)
      }),
    ),
    setLevel: os.logs.setLevel.handler(
      handlerGen(function* ({input}) {
        const levels = yield* LogLevel.Service
        const store = yield* LogStore.Service
        yield* levels.set(input.level, input.scope)
        return {...(yield* levels.get), dropped: yield* store.dropped}
      }),
    ),
    setRedact: os.logs.setRedact.handler(
      handlerGen(function* ({input}) {
        const levels = yield* LogLevel.Service
        const store = yield* LogStore.Service
        yield* levels.setRedact(input.redact)
        return {...(yield* levels.get), dropped: yield* store.dropped}
      }),
    ),
    write: os.logs.write.handler(
      handlerGen(function* ({input}) {
        const levels = yield* LogLevel.Service
        const {widget} = yield* levels.get
        const kept = input.events.filter((event) => keptAtLevel(widget, event))
        const stored = levels.redacting()
          ? kept.map((event) => ({...event, fields: redactLogFields(event.fields)}))
          : kept
        yield* LogStore.Service.use((store) => store.write(stored))
        yield* Effect.forEach(input.events, emitClientEvent, {discard: true})
        return {ok: true as const}
      }),
    ),
    query: os.logs.query.handler(
      handlerGen(function* ({input}) {
        return yield* LogStore.queryStored(yield* LogStore.Service, yield* LogLevel.Service, input)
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

function emitClientEvent(event: ClientLogEvent) {
  const {message, ...fields} = event.fields
  return logAtLevel(event.level, typeof message === 'string' ? message : '[client] log event').pipe(
    Effect.annotateLogs({...fields, source: 'client', service: event.service, clientTimestamp: event.timestamp}),
    Effect.updateContext((context: Context.Context<never>) => Context.omit(EvlogLogger)(context)),
  )
}
