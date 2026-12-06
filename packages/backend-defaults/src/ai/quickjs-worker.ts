import type {MessagePort} from 'node:worker_threads'
import {setTimeout as delay} from 'node:timers/promises'
import {z} from 'zod'
import {createORPCClient} from '@orpc/client'
import {RPCLink} from '@orpc/client/message-port'
import type {RouterClient} from '@orpc/server'
import {createQuickJSIsolateDriver} from '@tanstack/ai-isolate-quickjs'
import type {ExecutionResult, ToolBinding} from '@tanstack/ai-code-mode'
import type {ToolRouter} from './quickjs-thread.js'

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

export default async function runQuickJS(task: QuickJSTask): Promise<ExecutionResult> {
  const host: Host = createORPCClient(new RPCLink({port: task.port}))
  try {
    await host.started()
    const result = await execution(task, host).catch(failedRun)
    const retiring = retiringError(result)
    if (retiring === null) return result
    await host.retire({error: retiring, logs: result.logs ?? []})
    return await new Promise<never>(() => {})
  } finally {
    task.port.close()
  }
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

async function execution(task: QuickJSTask, host: Host): Promise<ExecutionResult> {
  const running = new AbortController()
  const context = await createQuickJSIsolateDriver(task).createContext({
    bindings: {
      ...Object.fromEntries(task.names.map((name) => [name, bindingOver(host, name)])),
      [TIMER_BINDING]: timerBinding(task.timeout, running.signal),
    },
    timeout: task.timeout,
    memoryLimit: task.memoryLimit,
  })
  const result = await context.execute(`${TIMERS}\n${emptyArgumentDefaults(task.names)}\n${task.code}`).catch(failedRun)
  running.abort()
  await context.dispose()
  return result
}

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
