import {isEqual} from 'es-toolkit'
import {Context, Effect, Layer, Stream, SubscriptionRef} from 'effect'
import {
  createLogger,
  isLevelEnabled,
  type DrainContext,
  type EnrichContext,
  type LogLevel,
  type RequestLogger,
  type TailSamplingContext,
  type WideEvent,
} from 'evlog'
import {redactEvent, resolveRedactConfig, runEnrichAndDrain} from 'evlog/toolkit'
import {z} from 'zod'
import {LOG_REDACTION} from '@conciv/errors'
import type {EvlogWrite} from '@conciv/errors/effect-log'
import type {EffectiveLogs} from '@conciv/types/config-types'
import {jsonText} from './shared.js'

export type LogDrain = (context: DrainContext) => void

export type RpcEvents = {
  readonly drain: LogDrain
  readonly enrich: (context: EnrichContext) => void
  readonly keep: (context: TailSamplingContext) => void
  readonly exclude: string[]
  readonly start: (logger: RequestLogger) => void
}

export interface Interface {
  readonly current: Effect.Effect<EffectiveLogs>
  readonly read: () => EffectiveLogs
  readonly changes: Stream.Stream<EffectiveLogs>
  readonly follow: (saved: Stream.Stream<EffectiveLogs>) => Effect.Effect<void>
  readonly log: EvlogWrite
  readonly drain: LogDrain
  readonly rpc: RpcEvents
}

export const Service = Context.Service<Interface>('@conciv/LogSettings')

export type Outputs = {
  readonly drain: LogDrain
  readonly service: string
  readonly environment: string
}

const EVERY_ROUTE = '/**'

function jsonShaped(fields: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return JSON.parse(jsonText(fields))
}

function kept(logs: EffectiveLogs, level: LogLevel): boolean {
  return logs.level !== 'off' && isLevelEnabled(level, logs.level)
}

const RequestIdSchema = z.object({requestId: z.string()})

const CallLogsSchema = z.object({
  requestLogs: z.array(z.object({level: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])})).optional(),
})

function callLevel(context: Readonly<Record<string, unknown>>): LogLevel {
  const logs = CallLogsSchema.safeParse(context).data?.requestLogs ?? []
  return logs.reduce<LogLevel>((top, {level}) => (isLevelEnabled(level, top) ? level : top), 'info')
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
      const state = {logs: initial}
      const exclude: string[] = []
      const calls = new Map<string, RequestLogger>()
      const masking = resolveRedactConfig(LOG_REDACTION)
      const apply = (logs: EffectiveLogs): void => {
        state.logs = logs
        exclude.splice(0, exclude.length, ...(logs.level === 'off' ? [EVERY_ROUTE] : []))
      }
      apply(initial)
      const log: EvlogWrite = (level, fields) => {
        const logs = state.logs
        if (!kept(logs, level)) return
        const event: WideEvent = {
          timestamp: new Date().toISOString(),
          level,
          service: outputs.service,
          environment: outputs.environment,
          ...jsonShaped(createLogger({...fields}).getContext()),
        }
        void runEnrichAndDrain(event, {drain: outputs.drain, redact: logs.redact ? LOG_REDACTION : false}, undefined)
      }
      const rpc: RpcEvents = {
        drain: (context) => {
          if (kept(state.logs, context.event.level)) outputs.drain(context)
        },
        enrich: ({event}) => {
          event.service = outputs.service
          event.environment = outputs.environment
          if (state.logs.redact && masking !== undefined) replaceFields(event, redactEvent(event, masking))
        },
        keep: ({context}) => {
          const requestId = RequestIdSchema.safeParse(context).data?.requestId
          if (requestId === undefined) return
          const logger = calls.get(requestId)
          calls.delete(requestId)
          if (logger !== undefined && !kept(state.logs, callLevel(context))) logger.discard()
        },
        exclude,
        start: (logger) => {
          logger.set({source: 'engine'})
          const requestId = RequestIdSchema.safeParse(logger.getContext()).data?.requestId
          if (requestId !== undefined) calls.set(requestId, logger)
        },
      }
      return Service.of({
        current: SubscriptionRef.get(ref),
        read: () => state.logs,
        changes: SubscriptionRef.changes(ref).pipe(Stream.changesWith(isEqual)),
        follow: (saved) =>
          saved.pipe(
            Stream.runForEach((logs) =>
              Effect.sync(() => apply(logs)).pipe(Effect.andThen(SubscriptionRef.set(ref, logs))),
            ),
            Effect.forkIn(scope),
            Effect.asVoid,
          ),
        log,
        drain: outputs.drain,
        rpc,
      })
    }),
  )
}
