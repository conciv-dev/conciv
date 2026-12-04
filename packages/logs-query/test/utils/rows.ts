import {Result} from 'effect'
import {compileWhere, makeWhereEnvironment, type PushedCondition} from '../../src/where.js'

const row = (fields: Record<string, string | number | null>) => ({
  id: `row-${String(fields['id'] ?? '')}`,
  timestamp: '2026-12-02T10:00:00.000Z',
  level: 'info',
  service: 'shop',
  environment: 'local',
  message: null,
  method: null,
  path: null,
  status: null,
  durationMs: null,
  requestId: null,
  source: null,
  sessionId: null,
  error: null,
  data: null,
  createdAt: '2026-12-02T10:00:00.000Z',
  ...fields,
})

export const rows = [
  row({id: 1, level: 'error', status: 404, source: 'client', sessionId: 's1', message: 'event ALPHA'}),
  row({id: 2, level: 'fatal', status: 500, source: 'engine', service: 'Shop'}),
  row({
    id: 3,
    level: 'info',
    sessionId: 's2',
    message: 'Event alpha',
    data: '{"kind":"request","http":{"method":"GET"}}',
  }),
  row({id: 4, level: 'warn', status: 200, source: 'client', data: '{"status":"404","kind":"timing"}'}),
  row({id: 5, level: 'Error', service: 'shop', status: 404}),
]

export function pushedHolds(condition: PushedCondition, stored: (typeof rows)[number]): boolean {
  const value = stored[condition.column]
  return value !== null && condition.values.includes(value)
}

export function compiled(where: string) {
  const result = compileWhere(makeWhereEnvironment(), where)
  if (Result.isFailure(result)) throw new Error(`refused: ${result.failure.detail}`)
  return result.success
}
