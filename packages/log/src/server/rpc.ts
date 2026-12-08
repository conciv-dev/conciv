import {middlewareGen, type WithEffectContext} from '@orpc/effect'
import {EvlogHandlerPlugin, getEvlogLogger, type EvlogLoggerContext} from '@orpc/evlog'
import type {Context} from '@orpc/server'
import type {EnrichContext} from 'evlog'
import {Effect, Exit} from 'effect'
import {z} from 'zod'
import * as LogSettings from './log-settings.js'
import {unitStorage} from './unit.js'

export {getEvlogLogger as requestLogger, type EvlogLoggerContext} from '@orpc/evlog'
export {EvlogLogger} from 'evlog/effect'

const RpcEventSchema = z.object({rpc: z.object({method: z.string()})})

function titledRpcEvent({event}: EnrichContext): void {
  const method = RpcEventSchema.safeParse(event).data?.rpc.method
  if (event['message'] === undefined && method !== undefined) event['message'] = `rpc ${method}`
}

export function rpcEventsPlugin<T extends Context>(events: LogSettings.RpcEvents = {}): EvlogHandlerPlugin<T> {
  return new EvlogHandlerPlugin<T>({
    logAbort: true,
    storage: unitStorage(),
    ...events,
    enrich: async (context) => {
      titledRpcEvent(context)
      await events.enrich?.(context)
    },
  })
}

export function makeEngineLevelGate() {
  return middlewareGen<EvlogLoggerContext & WithEffectContext<LogSettings.Interface>>(function* ({context, next}) {
    const logger = getEvlogLogger(context)
    const settings = yield* LogSettings.Service
    if (logger === undefined) return yield* next()
    settings.openUnits.add(logger)
    return yield* Effect.onExit(next(), (exit) =>
      Effect.sync(() => {
        if (Exit.isSuccess(exit)) LogSettings.discardBelowLevel(logger, settings.read())
        settings.openUnits.delete(logger)
      }),
    )
  })
}
