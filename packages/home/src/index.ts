import {z} from 'zod'
import {Effect, FileSystem} from 'effect'
import {evlogLoggerLayer} from '@internal/log/effect'
import {FetchHttpClient, HttpClient} from 'effect/http'
import {catalogError, causeFrom, engineErrors} from '@conciv/errors'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {acquireHomeDb, type EngineRow, listEngines, prepareRegistry, retireEngine} from './registry/home-db.js'

export * from './registry/home-db.js'

const HealthSchema = z.object({ok: z.literal(true), id: z.string()})
const RefusedSchema = z.object({cause: z.object({code: z.literal('ECONNREFUSED')})})
const SignalErrorSchema = z.object({code: z.enum(['ESRCH', 'EPERM'])})

type Verdict = {row: EngineRow; kind: 'live' | 'retire'} | {row: EngineRow; kind: 'unreachable'; error: string}

type CheckOptions = {timeoutMs: number; roots?: string[]}

export function checkEngines(home: string, options: CheckOptions) {
  return Effect.runPromise(probeEngines(home, options).pipe(Effect.provide(evlogLoggerLayer())))
}

const failed = (cause: unknown) => catalogError(cause) ?? engineErrors.HOME_REGISTRY_FAILED(causeFrom(cause))

export const probeEngines = Effect.fn('core.home.checkEngines')(
  function* (home: string, options: CheckOptions) {
    const prepared = yield* prepareRegistry(home)
    const listed = yield* Effect.scoped(
      acquireHomeDb(prepared).pipe(Effect.flatMap((db) => Effect.try({try: () => listEngines(db), catch: failed}))),
    )
    const roots = options.roots
    const rows = roots === undefined ? listed : listed.filter((row) => roots.includes(row.root))
    const verdicts = yield* Effect.forEach(rows, (row) => probe(row, options.timeoutMs), {concurrency: 'unbounded'})
    const retired = verdicts.filter((verdict) => verdict.kind === 'retire')
    if (retired.length > 0) {
      const now = Date.now()
      yield* Effect.scoped(
        acquireHomeDb(prepared).pipe(
          Effect.flatMap((db) =>
            Effect.try({try: () => retired.forEach((verdict) => retireEngine(db, verdict.row.id, now)), catch: failed}),
          ),
        ),
      )
    }
    return {
      live: verdicts.filter((verdict) => verdict.kind === 'live').map((verdict) => verdict.row),
      unreachable: verdicts.flatMap((verdict) =>
        verdict.kind === 'unreachable' ? [{root: verdict.row.root, error: verdict.error}] : [],
      ),
    }
  },
  Effect.provide(NodeFileSystem.layer),
  Effect.provide(FetchHttpClient.layer),
)

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    const signalled = SignalErrorSchema.safeParse(error)
    if (!signalled.success) throw error
    return signalled.data.code === 'EPERM'
  }
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
}

function healthVerdict(row: EngineRow, status: number, text: string): Verdict {
  const health = HealthSchema.safeParse(parsedJson(text))
  if (!health.success) return {row, kind: 'unreachable', error: `/health answered HTTP ${status} without an engine id`}
  return {row, kind: health.data.id === row.id ? 'live' : 'retire'}
}

const probe = Effect.fn('core.home.probe')(function* (row: EngineRow, timeoutMs: number) {
  const origin = URL.canParse(row.apiBase) ? new URL(row.apiBase).origin : undefined
  const retired: Verdict = {row, kind: 'retire'}
  if (origin === undefined || !(yield* Effect.try({try: () => processAlive(row.pid), catch: failed}))) return retired
  const fs = yield* FileSystem.FileSystem
  const root = yield* Effect.result(fs.exists(row.root))
  if (root._tag === 'Failure') {
    const cause = root.failure.reason.cause
    return {
      row,
      kind: 'unreachable',
      error: cause instanceof Error ? cause.message : root.failure.message,
    } satisfies Verdict
  }
  if (!root.success) return retired
  return yield* HttpClient.get(`${origin}/health`).pipe(
    Effect.flatMap((response) => Effect.map(response.text, (text) => healthVerdict(row, response.status, text))),
    Effect.timeoutOrElse({
      duration: timeoutMs,
      orElse: () =>
        Effect.succeed<Verdict>({row, kind: 'unreachable', error: 'The operation was aborted due to timeout'}),
    }),
    Effect.catch((error) => {
      const cause = error.cause ?? error
      const verdict: Verdict = RefusedSchema.safeParse(cause).success
        ? retired
        : {row, kind: 'unreachable', error: cause instanceof Error ? cause.message : String(cause)}
      return Effect.succeed(verdict)
    }),
  )
})
