import {isEqual} from 'es-toolkit'
import {Effect, Layer, Stream, SubscriptionRef} from 'effect'
import {createLogger, definePlugin, type RequestLogger, type WideEvent} from 'evlog'
import {redactEvent, resolveRedactConfig, runEnrichAndDrain} from 'evlog/toolkit'
import type {EffectiveLogs} from '@conciv/types/config-types'
import type {EvlogWrite} from '../effect-log.js'
import {dropEntriesBelowLevel, kept, Service, type LogDrain, type RpcEvents} from '../log-settings.js'
import {LOG_REDACTION} from '../start-logger.js'
import {jsonText} from './shared.js'

export * from '../log-settings.js'

export type Outputs = {
  readonly drain: LogDrain
  readonly service: string
  readonly environment: string
}

function jsonShaped(fields: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return JSON.parse(jsonText(fields))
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
      const log: EvlogWrite = (level, fields) => {
        const logs = read()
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
        drain: outputs.drain,
        rpc,
        openUnits,
      })
    }),
  )
}
