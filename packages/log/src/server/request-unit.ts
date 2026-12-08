import {bindStreamingResponseLifecycle, defineFrameworkIntegration, shouldDeferEmitForResponse} from 'evlog/toolkit'
import * as LogSettings from './log-settings.js'
import {unitStorage} from './unit.js'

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
    const {logger, finish, finishResponse, runWith} = requests.start(request, settings.rpc)
    logger.set({message: action, action})
    const close = (): void => {
      settings.openUnits.delete(logger)
    }
    settings.openUnits.add(logger)
    try {
      const response = await runWith(handle)
      if (shouldDeferEmitForResponse(response)) {
        return bindStreamingResponseLifecycle(await finishResponse(response, {status: response.status}), close)
      }
      LogSettings.discardUnitWithNothingToSay(logger, settings.read())
      close()
      await finish({status: response.status})
      return response
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error))
      close()
      await finish({status: 500, error: failure})
      throw error
    }
  }
}
