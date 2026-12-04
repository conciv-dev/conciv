import type {EngineClient} from '@conciv/client'
import type {LogsQueryInput} from '@conciv/protocol'

type Written = {
  readonly level: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'
  readonly fields: Record<string, unknown>
}

export const service = 'logs-journey'

export const ours = `service == "${service}"`

export const settled = '2026-12-03T00:00:00+00:00'

export const stamp = (minute: number) => `2026-12-02T10:0${minute}:00.000Z`

export const written: readonly Written[] = [
  {
    level: 'info',
    fields: {message: 'Event alpha', status: 200, durationMs: 10, kind: 'request', http: {method: 'GET'}},
  },
  {level: 'info', fields: {message: 'event ALPHA', status: 404, durationMs: 12.5, kind: 'timing'}},
  {level: 'error', fields: {message: 'checkout failed', status: 500, sessionId: 's1'}},
  {level: 'fatal', fields: {message: 'checkout timed out', status: 503, path: '/checkout'}},
  {level: 'warn', fields: {message: 'no status', kind: 'request'}},
  {level: 'info', fields: {status: '404'}},
  {
    level: 'info',
    fields: {
      message: 'spoofed',
      timestamp: '1999-01-01T00:00:00.000Z',
      level: 'fatal',
      service: 'spoof',
      environment: 'prod',
    },
  },
  {level: 'error', fields: {message: 'object error', error: {code: 'E1'}}},
  {level: 'error', fields: {message: 'string error', error: 'plain string error', sessionId: 's1'}},
]

export const AVAILABLE =
  'Available: data, durationMs, environment, error, id, level, message, method, path, requestId, service, sessionId, source, status, timestamp'

export async function readPages(rpc: EngineClient, input: LogsQueryInput, cursor?: string): Promise<string[]> {
  const page = await rpc.logs.query({...input, cursor})
  const ids = page.events.map((event) => event.id)
  return page.next === null ? ids : [...ids, ...(await readPages(rpc, input, page.next))]
}

export async function messages(rpc: EngineClient, input: LogsQueryInput): Promise<(string | null)[]> {
  return (await rpc.logs.query(input)).events.map((event) => event.message)
}
