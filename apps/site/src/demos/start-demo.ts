import {createORPCClient} from '@orpc/client'
import {createMemoryHistory} from '@tanstack/react-router'
import type {EngineClient} from '@conciv/client'
import {Command, Definition as Page, Operations, Outcome, PAGE_TOOL_PREFIX} from '@conciv/plugin-page/rpc'
import {connectDriver, type Answer, type Driver} from '@conciv/simulation/driver'
import {connectUi} from '@conciv/simulation/frontend'
import {z} from 'zod'
import {createFakeEngine, type FakeHarness, type FakeTool} from '@internal/test-utils'
import {OpaqueEngineRef} from '@internal/frontend-defaults/engine-ref'
import {PLAYGROUND_LABELS, type PlaygroundLabels} from './demo-host'
import {createHold, createPace} from './pace'
import type {PluginEntry} from '@conciv/app'
import type {DemoEmit, DemoProgress, DemoScript, DemoServices} from './demo-script'
import {projectVersion, shelf} from './demo-plugins'
import {testRunnerExtras} from './test-runner'

const DEMO_APP_ROOT = 'data-demo-app'

const SESSION = 'ses_demo'

const AGENT = 'demo-agent'

const TIMEOUT_MS = 10_000

const TOKENS_PER_SECOND = 12

const TOOL_LATENCY_MS = 1400

const CONTROL: `rpc.${typeof Page.id}.control` = `rpc.${Page.id}.control`

const RequestInput = Page.methods.command.input

const ResultInput = Page.methods.result.input

const ToolInput = z.record(z.string(), z.unknown())

const START = {panel: `/panel/${SESSION}?open=true`, quick: '/quick'} as const

type Waiting = {readonly command: Command; readonly settle: (outcome: Outcome) => void}

type ToolRun = {readonly mutating: boolean}

type PageToolsOptions = {
  readonly client: () => EngineClient
  readonly emit: DemoEmit
  readonly asks: readonly string[]
  readonly onRun: (run: ToolRun) => void
}

function pageTools({client, emit, asks, onRun}: PageToolsOptions) {
  const waiting = new Map<string, Waiting>()
  const ask = async (command: Command): Promise<unknown> => {
    const {focusedTabId} = await client().tabs.list({sessionId: SESSION})
    if (focusedTabId === null) throw new Error('the demo page is not open in the widget')
    const requestId = crypto.randomUUID()
    const answered = Promise.withResolvers<Outcome>()
    waiting.set(requestId, {command, settle: answered.resolve})
    emit(CONTROL, {type: 'command', tabId: focusedTabId, requestId})
    const outcome = await answered.promise.finally(() => waiting.delete(requestId))
    if (outcome.type === 'failure') throw new Error(outcome.message)
    return outcome.result.value
  }
  const tools = Object.fromEntries(
    Operations.map((operation): [string, FakeTool] => {
      const name = `${PAGE_TOOL_PREFIX}${operation.name}`
      const run = (input: unknown) => {
        onRun({mutating: operation.mutating})
        return ask({
          action: operation.action.parse({...ToolInput.parse(input), type: operation.name}),
          agentId: AGENT,
          timeoutMs: TIMEOUT_MS,
        })
      }
      return [name, asks.includes(name) ? {ask: {title: `Read the page: ${operation.name}`}, run} : {run}]
    }),
  )
  const handlers = {
    command: (input: unknown) => {
      const found = waiting.get(RequestInput.parse(input).requestId)
      if (found === undefined) throw new Error('no page command is waiting for that request')
      return found.command
    },
    result: (input: unknown) => {
      const parsed = ResultInput.parse(input)
      waiting.get(parsed.requestId)?.settle(parsed.outcome)
    },
    'captures.list': () => ({captures: [], cssBundles: {}}),
    symbolicate: () => null,
  }
  return {tools, handlers}
}

async function runSettled(client: EngineClient, signal: AbortSignal): Promise<void> {
  const changes = (await client.sessions.changes(undefined, {signal}))[Symbol.asyncIterator]()
  do {
    const session = await client.sessions.get({sessionId: SESSION}, {signal})
    if (!session.running) return
  } while (!(await changes.next()).done)
}

const WIDGET_PLUGINS: Record<NonNullable<DemoServices['widgetPlugins']>[number], PluginEntry> = {
  'project-version': [{id: 'project-version', windowEntry: async () => ({default: projectVersion})}, {}],
  shelf: [{id: 'shelf', windowEntry: async () => ({default: shelf})}, {}],
}

function serviceTools(services: DemoServices): Readonly<Record<string, FakeTool>> {
  return Object.fromEntries(
    Object.entries(services.tools ?? {}).map(([name, tool]): [string, FakeTool] => [
      name,
      tool.ask === undefined ? {run: () => tool.result} : {ask: {title: tool.ask}, run: () => tool.result},
    ]),
  )
}

function keepReaderFocus(host: HTMLElement) {
  return async <T>(run: () => Promise<T>): Promise<T> => {
    const reader = document.activeElement
    try {
      return await run()
    } finally {
      const now = document.activeElement
      if (reader !== now && now !== null && host.contains(now) && !(reader !== null && host.contains(reader))) {
        if (reader instanceof HTMLElement && reader !== document.body) reader.focus({preventScroll: true})
        else if (now instanceof HTMLElement) now.blur()
      }
    }
  }
}

function demoHarness(labels: PlaygroundLabels): FakeHarness {
  return {
    models: [{id: 'playground', name: labels.model}],
    defaultModel: 'playground',
    modelsFailed: false,
    harness: {id: 'playground', name: labels.session, imageInput: false, persistentPty: false},
    login: {loggedIn: true},
  }
}

export type DemoOptions = {
  readonly script: DemoScript
  readonly host: HTMLElement
  readonly reducedMotion: boolean
  readonly signal: AbortSignal
  readonly onProgress: (progress: DemoProgress) => void
}

export type StartedDemo = {
  readonly finished: Promise<void>
  readonly start: (speed: number) => void
  readonly hold: () => void
  readonly resume: () => void
  readonly setSpeed: (speed: number) => void
}

type Followed = {
  readonly onTurn: () => void
  readonly onTool: () => void
}

function followAnswer(answer: Answer, followed: Followed): void {
  if (answer.kind !== 'answer') return
  answer.items.forEach((item) => {
    if (item.type === 'toolCall') followed.onTool()
  })
}

function followDriver(driver: Driver, followed: Followed): Driver {
  return {
    ...driver,
    serve: (handler) =>
      driver.serve(async (request) => {
        if (request.messages.at(-1)?.role === 'user') followed.onTurn()
        const answer = await handler(request)
        followAnswer(answer, followed)
        return answer
      }),
  }
}

export async function startDemo(options: DemoOptions): Promise<StartedDemo> {
  const {script} = options
  const labels = script.labels ?? PLAYGROUND_LABELS
  const hold = createHold()
  hold.hold()
  const pace = createPace(options.reducedMotion, hold)
  const stopping = new AbortController()
  const cleanups: (() => void)[] = [hold.resume]
  stopping.signal.addEventListener('abort', () => cleanups.toReversed().forEach((cleanup) => cleanup()), {once: true})
  options.signal.addEventListener('abort', () => stopping.abort(), {once: true, signal: stopping.signal})
  const progress: {current: DemoProgress} = {
    current: {
      turn: 1,
      turns: script.turns,
      step: undefined,
      tools: 0,
      toolsTotal: script.tools,
      pageChanges: 0,
      ended: false,
    },
  }
  const report = (next: Partial<DemoProgress>): void => {
    progress.current = {...progress.current, ...next}
    options.onProgress(progress.current)
  }
  const turns = {count: 0}
  const services = script.services ?? {}
  const emit: DemoEmit = (type, data) => engine.emit(type, data)
  const tests =
    services.testRun === undefined
      ? undefined
      : testRunnerExtras(services.testRun.events, services.testRun.result)(emit)
  const page = pageTools({
    client: () => client,
    emit,
    asks: script.asks,
    onRun: ({mutating}) => {
      if (mutating) report({pageChanges: progress.current.pageChanges + 1})
    },
  })
  const paced = async (value: number): Promise<number> => {
    await hold.wait(stopping.signal)
    return value
  }
  const engine = createFakeEngine({
    simulation: true,
    ...(options.reducedMotion
      ? {}
      : {
          tokensPerSecond: () => paced(TOKENS_PER_SECOND * pace.speed()),
          toolLatencyMs: () => paced(TOOL_LATENCY_MS / pace.speed()),
        }),
    sessions: [{id: SESSION, title: labels.session}],
    harnesses: [demoHarness(labels)],
    tools: {...page.tools, ...serviceTools(services), ...tests?.tools},
    plugins: {[Page.id]: page.handlers, ...tests?.rpc},
    bundles: [
      {
        info: {
          id: 'conciv.page',
          source: {type: 'builtin'},
          features: {server: true, rpc: true},
          state: {status: 'active'},
          options: {root: `[${DEMO_APP_ROOT}]`},
        },
      },
      ...(tests?.bundles ?? []),
    ],
  })
  const client = createORPCClient<EngineClient>(engine.connection.link)
  cleanups.push(() => engine.dispose())
  try {
    options.signal.throwIfAborted()
    const {createConciv} = await import('@conciv/app')
    const conciv = createConciv({
      settings: {surface: 'dock', launcher: false},
      plugins: (services.widgetPlugins ?? []).map((id) => WIDGET_PLUGINS[id]),
      engine: OpaqueEngineRef.createInstance('v1', {
        apiBase: engine.apiBase,
        connection: engine.connection,
        history: createMemoryHistory({initialEntries: [START[script.screen]]}),
        drive: true,
      }),
    })
    cleanups.push(() => conciv.unmount())
    await conciv.mount(options.host)
    const ports = engine.drive()
    const [driver, ui] = await Promise.all([connectDriver(ports.backend), connectUi(ports.ui)])
    report({})
    const step = async (label: string): Promise<void> => {
      report({step: label})
      await pace.beat(stopping.signal)
    }
    const onTurn = (): void => {
      turns.count += 1
      report({turn: Math.max(turns.count, 1)})
    }
    const playThrough = async (): Promise<void> => {
      try {
        await script.play({
          driver: followDriver(driver, {onTurn, onTool: () => report({tools: progress.current.tools + 1})}),
          ui: ui.client,
          signal: stopping.signal,
          step,
          mark: (label) => report({step: label}),
          settled: () => runSettled(client, stopping.signal),
          act: keepReaderFocus(options.host),
        })
        await runSettled(client, stopping.signal)
        if (!stopping.signal.aborted) report({ended: true})
      } finally {
        ui.close()
        await driver.close()
      }
    }
    return {
      finished: playThrough(),
      start: (speed) => {
        pace.setSpeed(speed)
        hold.resume()
      },
      hold: hold.hold,
      resume: hold.resume,
      setSpeed: pace.setSpeed,
    }
  } catch (error) {
    stopping.abort()
    throw error
  }
}
