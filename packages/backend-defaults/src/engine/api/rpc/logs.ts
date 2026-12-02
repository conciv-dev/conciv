import {handlerGen} from '@orpc/effect'
import type {ContractedRouter} from '@orpc/server'
import {Context, Effect, Stream} from 'effect'
import {EvlogLogger} from 'evlog/effect'
import type {contract} from '@conciv/protocol'
import * as LogLevel from '../../../util/observability/log-level.js'
import * as LogStore from '../../../util/observability/log-store.js'
import {logAtLevel, type LogLevel as Level} from '../../../util/observability/host-sink.js'
import {os, type EngineRpcContext, type RpcDeps} from './mount.js'
import {relayEvents} from './relay-events.js'

export function logsRouter(settings: RpcDeps['settings']): ContractedRouter<typeof contract.logs, EngineRpcContext> {
  return {
    level: os.logs.level.handler(
      handlerGen(function* ({signal}) {
        const changes = yield* Stream.toAsyncIterableEffect(
          Stream.unwrap(
            Effect.gen(function* () {
              const levels = yield* LogLevel.Service
              const store = yield* LogStore.Service
              return levels.changes.pipe(Stream.map((current) => ({...current, dropped: store.dropped()})))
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
        if (input.scope !== 'all') yield* levels.override(input.level, input.scope)
        else {
          yield* levels.save(input.level, input.scope)
          const project = yield* Effect.promise(() => settings.file('project', 'conciv'))
          yield* Effect.promise(() => project.set('logLevel', input.level))
        }
        return {...(yield* levels.get), dropped: store.dropped()}
      }),
    ),
    write: os.logs.write.handler(
      handlerGen(function* ({input}) {
        yield* Effect.forEach(input.events, writeClientEvent, {discard: true})
        return {ok: true as const}
      }),
    ),
    query: os.logs.query.handler(
      handlerGen(function* ({input}) {
        const {engine} = yield* LogLevel.Service.use((levels) => levels.get)
        const found = yield* LogStore.Service.use((store) => store.query(input))
        return {level: engine, events: [...found.events], groups: [...found.groups], next: found.next}
      }),
    ),
    attributes: os.logs.attributes.handler(
      handlerGen(function* ({input}) {
        return yield* LogStore.Service.use((store) => store.attributes(input))
      }),
    ),
    tail: os.logs.tail.handler(
      handlerGen(function* ({input, signal}) {
        const rows = yield* Stream.toAsyncIterableEffect(
          Stream.unwrap(LogStore.Service.use((store) => Effect.succeed(store.tail))).pipe(
            Stream.filter(
              (row) =>
                (input.source === undefined || row.source === input.source) &&
                (input.level === undefined || input.level.some((level) => level === row.level)),
            ),
          ),
        )
        return relayEvents(rows[Symbol.asyncIterator](), signal)
      }),
    ),
    cleanup: os.logs.cleanup.handler(
      handlerGen(function* () {
        return yield* LogStore.Service.use((store) => outsideRequestLog(store.cleanup))
      }),
    ),
  }
}

export function outsideRequestLog<A, E>(effect: Effect.Effect<A, E>): Effect.Effect<A, E> {
  return effect.pipe(Effect.updateContext((context: Context.Context<never>) => Context.omit(EvlogLogger)(context)))
}

function eventTimestamp(timestamp: string): Record<string, string> {
  const time = Date.parse(timestamp)
  return Number.isNaN(time) ? {} : {timestamp: new Date(time).toISOString()}
}

function textField(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function clientMessage(fields: Readonly<Record<string, unknown>>): string {
  const kind = textField(fields.kind)
  const name = textField(fields.name)
  if (kind !== undefined && name !== undefined) return `${kind} ${name}`
  return name ?? textField(fields.plugin) ?? '[client] log event'
}

function writeClientEvent(event: {
  readonly level: Level
  readonly timestamp: string
  readonly service: string
  readonly fields: Readonly<Record<string, unknown>>
}) {
  const {message, ...fields} = event.fields
  return logAtLevel(event.level, textField(message) ?? clientMessage(fields)).pipe(
    Effect.annotateLogs({...fields, source: 'client', service: event.service, ...eventTimestamp(event.timestamp)}),
    outsideRequestLog,
  )
}
