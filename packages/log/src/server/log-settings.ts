import {isEqual} from 'es-toolkit'
import {Context, Effect, Layer, Stream, SubscriptionRef} from 'effect'
import {
  createLogger,
  definePlugin,
  getEnvironment,
  isLevelEnabled,
  type DrainContext,
  type LogLevel,
  type RequestLogger,
  type WideEvent,
} from 'evlog'
import {redactEvent, resolveRedactConfig, runEnrichAndDrain, type BaseEvlogOptions} from 'evlog/toolkit'
import {z} from 'zod'
import {EventLevel} from '@conciv/protocol'
import type {EffectiveLogs} from '@conciv/types/config-types'
import type {EvlogWrite} from '../effect-log.js'
import {LOG_REDACTION} from '../start-logger.js'
import {jsonText} from './shared.js'

export type LogDrain = (context: DrainContext) => void

export type RpcEvents = Pick<BaseEvlogOptions, 'drain' | 'enrich' | 'exclude' | 'plugins'>

export interface Interface {
  readonly read: () => EffectiveLogs
  readonly changes: Stream.Stream<EffectiveLogs>
  readonly follow: (saved: Stream.Stream<EffectiveLogs>) => Effect.Effect<void>
  readonly log: EvlogWrite
  readonly host: EvlogWrite
  readonly drain: LogDrain
  readonly rpc: RpcEvents
  readonly openUnits: WeakSet<RequestLogger>
}

export const Service = Context.Service<Interface>('@conciv/LogSettings')

export type Outputs = {
  readonly drain: LogDrain
  readonly host?: LogDrain | undefined
  readonly service: string
  readonly environment: string
}

export type WrittenLogs = Pick<EffectiveLogs, 'level' | 'redact'>

export type EventWriteOptions = {
  readonly service: string
  readonly environment?: string | undefined
  readonly logs: () => WrittenLogs
  readonly drain?: LogDrain | undefined
}

function jsonShaped(fields: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return JSON.parse(jsonText(fields))
}

export function kept(logs: Pick<EffectiveLogs, 'level'>, level: LogLevel): boolean {
  return logs.level !== 'off' && isLevelEnabled(level, logs.level)
}

const CallSchema = z.object({
  error: z.unknown().optional(),
  requestLogs: z.array(z.object({level: EventLevel})).optional(),
})

export function callLevel(context: Readonly<Record<string, unknown>>): LogLevel {
  const call = CallSchema.safeParse(context).data
  const logged = new Set(call?.requestLogs?.map(({level}) => level))
  if (logged.has('fatal')) return 'fatal'
  if (call?.error !== undefined) return 'error'
  if (logged.has('warn')) return 'warn'
  return 'info'
}

const EntrySchema = z.object({level: EventLevel})

function entryKept(entry: unknown, logs: EffectiveLogs): boolean {
  const level = EntrySchema.safeParse(entry).data?.level
  return level === undefined || kept(logs, level)
}

function dropEntriesBelowLevel(event: WideEvent, logs: EffectiveLogs): void {
  const entries = event['requestLogs']
  if (!Array.isArray(entries)) return
  event['requestLogs'] = entries.filter((entry) => entryKept(entry, logs))
}

export function discardBelowLevel(logger: RequestLogger, logs: EffectiveLogs): void {
  if (!kept(logs, callLevel(logger.getContext()))) logger.discard()
}

function holdsKeptEntry(context: Readonly<Record<string, unknown>>, logs: EffectiveLogs): boolean {
  const entries = context['requestLogs']
  return Array.isArray(entries) && entries.some((entry) => entryKept(entry, logs))
}

export function discardUnitWithNothingToSay(logger: RequestLogger, logs: EffectiveLogs): void {
  const context = logger.getContext()
  const level = callLevel(context)
  if (!kept(logs, level) || (level === 'info' && !holdsKeptEntry(context, logs))) logger.discard()
}

function openWhileEmitting(openUnits: WeakSet<RequestLogger>) {
  return definePlugin({
    name: 'conciv-open-units',
    onRequestStart: ({logger}) => {
      openUnits.add(logger)
    },
    onRequestFinish: ({logger}) => {
      openUnits.delete(logger)
    },
  })
}

export function eventWrite({service, environment, logs, drain}: EventWriteOptions): EvlogWrite {
  return (level, fields) => {
    const current = logs()
    if (!kept(current, level)) return
    const event: WideEvent = {
      timestamp: new Date().toISOString(),
      level,
      service,
      environment: environment ?? getEnvironment().environment,
      ...jsonShaped(createLogger({...fields}).getContext()),
    }
    void runEnrichAndDrain(event, {drain, redact: current.redact ? LOG_REDACTION : false}, undefined)
  }
}

function replaceFields(event: WideEvent, fields: Readonly<Record<string, unknown>>): void {
  Object.keys(event)
    .filter((key) => !Object.hasOwn(fields, key))
    .forEach((key) => Reflect.deleteProperty(event, key))
  Object.assign(event, fields)
}

export function layer(initial: EffectiveLogs, outputs: Outputs) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const scope = yield* Effect.scope
      const ref = yield* SubscriptionRef.make(initial)
      const read = (): EffectiveLogs => SubscriptionRef.getUnsafe(ref)
      const rpcRoutesOff: string[] = []
      const closeRpcRoutesAtOff = (logs: EffectiveLogs): void => {
        rpcRoutesOff.splice(0, rpcRoutesOff.length, ...(logs.level === 'off' ? ['/**'] : []))
      }
      closeRpcRoutesAtOff(initial)
      const masking = resolveRedactConfig(LOG_REDACTION)
      const openUnits = new WeakSet<RequestLogger>()
      const written = {service: outputs.service, environment: outputs.environment, logs: read}
      const log = eventWrite({...written, drain: outputs.drain})
      const host = eventWrite({...written, drain: outputs.host})
      const rpc: RpcEvents = {
        drain: (context) => {
          if (kept(read(), context.event.level)) outputs.drain(context)
        },
        enrich: ({event}) => {
          event.service = outputs.service
          event.environment = outputs.environment
          event['source'] = 'engine'
          dropEntriesBelowLevel(event, read())
          if (read().redact && masking !== undefined) replaceFields(event, redactEvent(event, masking))
        },
        exclude: rpcRoutesOff,
        plugins: [openWhileEmitting(openUnits)],
      }
      return Service.of({
        read,
        changes: SubscriptionRef.changes(ref).pipe(Stream.changesWith(isEqual)),
        follow: (saved) =>
          saved.pipe(
            Stream.runForEach((logs) =>
              Effect.sync(() => closeRpcRoutesAtOff(logs)).pipe(Effect.andThen(SubscriptionRef.set(ref, logs))),
            ),
            Effect.forkIn(scope),
            Effect.asVoid,
          ),
        log,
        host,
        drain: outputs.drain,
        rpc,
        openUnits,
      })
    }),
  )
}
