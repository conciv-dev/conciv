import {z} from 'zod'
import {Log} from '@internal/log/effect'
import {Context, Effect, Layer} from 'effect'
import {createORPCClient} from '@orpc/client'
import type {RouterClient} from '@orpc/server'
import {RPCLink} from '@orpc/client/message-port'
import type {ToolRouter} from './quickjs-thread.js'
import type {MessagePort} from 'node:worker_threads'
import {setTimeout as delay} from 'node:timers/promises'
import {createQuickJSIsolateDriver} from '@tanstack/ai-isolate-quickjs'
import type {ExecutionResult, ToolBinding} from '@tanstack/ai-code-mode'
import {catalogError, causeFrom, engineRuntimeErrors} from '@conciv/errors'

type Host = RouterClient<ToolRouter>

export type QuickJSTask = {
  code: string
  names: string[]
  timeout: number
  memoryLimit: number
  maxStackSize: number
  port: MessagePort
}

type RunError = {name: string; message: string}

const RETIRING_ERRORS: readonly string[] = [
  'TimeoutError',
  'MemoryLimitError',
  'StackOverflowError',
  'WasmRuntimeError',
  'RuntimeError',
]

const loaded = await createQuickJSIsolateDriver().createContext({bindings: {}})
await loaded.dispose()

const WorkerHost = Context.Service<Host>('@conciv/QuickJSWorkerHost')

function workerHost(port: MessagePort) {
  return Layer.effect(
    WorkerHost,
    Effect.gen(function* () {
      yield* Effect.acquireRelease(Effect.succeed(port), (channel) => Effect.sync(() => channel.close()))
      return yield* Effect.try({
        try: (): Host => createORPCClient(new RPCLink({port})),
        catch: (cause) => catalogError(cause) ?? engineRuntimeErrors.WORKER_HOST_FAILED(causeFrom(cause)),
      })
    }),
  )
}

const runTask = Effect.fn('CodeMode.runTask')(function* (task: QuickJSTask) {
  const host = yield* WorkerHost
  const unavailable = (cause: unknown) =>
    catalogError(cause) ?? engineRuntimeErrors.WORKER_HOST_FAILED(causeFrom(cause))
  yield* Effect.tryPromise({try: () => host.started(), catch: unavailable})
  const executed = yield* Effect.result(execution(task, host))
  const result = executed._tag === 'Failure' ? failedRun(executed.failure.cause ?? executed.failure) : executed.success
  const retiring = retiringError(result)
  if (retiring === null) return result
  yield* Effect.tryPromise({try: () => host.retire({error: retiring, logs: result.logs ?? []}), catch: unavailable})
  return yield* Effect.never
})

export default function runQuickJS(task: QuickJSTask): Promise<ExecutionResult> {
  const disconnected = Effect.callback<never>((resume) => {
    const closed = () => resume(Effect.interrupt)
    task.port.once('close', closed)
    return Effect.sync(() => {
      task.port.off('close', closed)
    })
  })
  return Effect.runPromise(runTask(task).pipe(Effect.raceFirst(disconnected), Effect.provide(workerHost(task.port))))
}

const TIMER_BINDING = '__conciv_timer'

const TimerInput = z.object({ms: z.number()})

const TIMERS = `{
  const wait = globalThis.${TIMER_BINDING}
  const live = new Set()
  let last = 0
  const delayOf = (ms) => ({ms: Math.max(Number(ms) || 0, 0)})
  globalThis.setTimeout = (callback, ms, ...args) => {
    const id = ++last
    live.add(id)
    wait(delayOf(ms)).then(() => live.delete(id) && callback(...args), () => live.delete(id))
    return id
  }
  globalThis.setInterval = (callback, ms, ...args) => {
    const id = ++last
    live.add(id)
    const tick = () => wait(delayOf(ms)).then(() => {
      if (!live.has(id)) return
      callback(...args)
      tick()
    }, () => live.delete(id))
    tick()
    return id
  }
  globalThis.clearTimeout = (id) => { live.delete(id) }
  globalThis.clearInterval = globalThis.clearTimeout
}`

const execution = Effect.fn('CodeMode.executeIsolate')(function* (task: QuickJSTask, host: Host) {
  const running = new AbortController()
  const context = yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: () =>
        createQuickJSIsolateDriver(task).createContext({
          bindings: {
            ...Object.fromEntries(task.names.map((name) => [name, bindingOver(host, name)])),
            [TIMER_BINDING]: timerBinding(task.timeout, running.signal),
          },
          timeout: task.timeout,
          memoryLimit: task.memoryLimit,
        }),
      catch: (cause) => engineRuntimeErrors.ISOLATE_OPEN_FAILED(causeFrom(cause)),
    }),
    (isolate) =>
      Effect.gen(function* () {
        running.abort()
        yield* Effect.tryPromise({
          try: () => isolate.dispose(),
          catch: (cause) => engineRuntimeErrors.ISOLATE_CLOSE_FAILED(causeFrom(cause)),
        }).pipe(Effect.catch((cause) => Log.error('The QuickJS context could not be released.', {cause})))
      }),
  )
  return yield* Effect.tryPromise({
    try: () => context.execute(`${TIMERS}\n${emptyArgumentDefaults(task.names)}\n${task.code}`),
    catch: (cause) => catalogError(cause) ?? engineRuntimeErrors.ISOLATE_EXECUTION_FAILED(causeFrom(cause)),
  })
}, Effect.scoped)

function timerBinding(timeout: number, signal: AbortSignal): ToolBinding {
  return {
    name: TIMER_BINDING,
    description: TIMER_BINDING,
    inputSchema: {},
    execute: (args) => delay(Math.min(TimerInput.parse(args).ms, timeout), undefined, {signal}),
  }
}

function emptyArgumentDefaults(names: string[]): string {
  return `for (const name of ${JSON.stringify(names)}) { const call = globalThis[name]; globalThis[name] = (input = {}) => call(input) }`
}

function failedRun(error: unknown): ExecutionResult {
  return {
    success: false,
    error: {
      name: error instanceof Error ? error.name : 'Error',
      message: error instanceof Error ? error.message : String(error),
    },
    logs: [],
  }
}

function retiringError(result: ExecutionResult): RunError | null {
  if (result.success || result.error === undefined || !RETIRING_ERRORS.includes(result.error.name)) return null
  return {name: result.error.name, message: result.error.message}
}

function bindingOver(host: Host, name: string): ToolBinding {
  return {
    name,
    description: name,
    inputSchema: {},
    execute: (args) => host.invoke({name, args}),
  }
}
