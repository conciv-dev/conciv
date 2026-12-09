import {
  bindStreamingResponseLifecycle,
  defineFrameworkIntegration,
  shouldDeferEmitForResponse,
  type StreamCompleteMeta,
} from 'evlog/toolkit'
import * as LogSettings from './log-settings.js'
import {unitStorage} from '../unit-storage.node.js'

export type RequestUnit = (action: string, request: Request, handle: () => Promise<Response>) => Promise<Response>

const requests = defineFrameworkIntegration<Request>({
  name: 'conciv-engine',
  extractRequest: (request) => ({
    method: request.method,
    path: new URL(request.url).pathname,
    headers: request.headers,
    requestId: request.headers.get('x-request-id') ?? undefined,
  }),
  attachLogger: () => undefined,
  storage: unitStorage(),
})

export function requestUnits(settings: LogSettings.Interface): RequestUnit {
  return async (action, request, handle) => {
    if (settings.read().level === 'off') return handle()
    const {logger, finish, runWith} = requests.start(request, settings.rpc)
    logger.set({message: action, action})
    const close = (): void => {
      settings.openUnits.delete(logger)
    }
    settings.openUnits.add(logger)
    try {
      const response = await runWith(handle)
      const judgeAndFinish = async (ended: StreamCompleteMeta): Promise<void> => {
        LogSettings.discardUnitWithNothingToSay(logger, settings.read())
        close()
        await finish(ended)
      }
      if (shouldDeferEmitForResponse(response)) return bindStreamingResponseLifecycle(response, judgeAndFinish)
      await judgeAndFinish({status: response.status})
      return response
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error))
      close()
      await finish({status: 500, error: failure})
      throw error
    }
  }
}
