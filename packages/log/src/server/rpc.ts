import {middlewareGen, type WithEffectContext} from '@orpc/effect'
import {EvlogHandlerPlugin, getEvlogLogger, type EvlogLoggerContext} from '@orpc/evlog'
import type {Context} from '@orpc/server'
import {isAsyncIteratorObject, wrapAsyncIterator} from '@orpc/shared'
import type {EnrichContext, RequestLogger} from 'evlog'
import {Effect} from 'effect'
import {z} from 'zod'
import * as LogSettings from './log-settings.js'
import {unitStorage} from '../unit-storage.node.js'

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

function discardWhenStreamEnds<T>(stream: AsyncIteratorObject<T>, discard: () => void) {
  const ended = {failed: false}
  return wrapAsyncIterator(stream, {
    onError: () => {
      ended.failed = true
    },
    onFinish: () => {
      if (!ended.failed) discard()
    },
  })
}

function judgedAtEnd<T extends {output: unknown}>(
  result: T,
  logger: RequestLogger,
  settings: LogSettings.Interface,
): T {
  const discard = () => LogSettings.discardBelowLevel(logger, settings.read())
  if (!isAsyncIteratorObject(result.output)) {
    discard()
    return result
  }
  return {...result, output: discardWhenStreamEnds(result.output, discard)}
}

export function makeEngineLevelGate() {
  return middlewareGen<EvlogLoggerContext & WithEffectContext<LogSettings.Interface>>(function* ({context, next}) {
    const logger = getEvlogLogger(context)
    const settings = yield* LogSettings.Service
    if (logger === undefined) return yield* next()
    return yield* Effect.map(next(), (result) => judgedAtEnd(result, logger, settings))
  })
}
