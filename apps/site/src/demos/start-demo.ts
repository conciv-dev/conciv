import {createORPCClient} from '@orpc/client'
import {createMemoryHistory} from '@tanstack/solid-router'
import type {EngineClient} from '@conciv/client'
import {Command, Definition as Page, Operations, Outcome, PAGE_TOOL_PREFIX} from '@conciv/plugin-page/rpc'
import {connectDriver} from '@conciv/simulation/driver'
import {connectUi} from '@conciv/simulation/frontend'
import {createFakeEngine, type FakeEngine, type FakeTool} from '@internal/test-utils'
import {OpaqueEngineRef} from '@internal/frontend-defaults/engine-ref'
import type {DemoScript} from './demo-script'

export const DEMO_APP_ROOT = 'data-demo-app'

const SESSION = 'ses_demo'

const AGENT = 'demo-agent'

const TIMEOUT_MS = 10_000

const TOKENS_PER_SECOND = 40

const CONTROL: `rpc.${typeof Page.id}.control` = `rpc.${Page.id}.control`

const RequestInput = Page.methods.command.input

const ResultInput = Page.methods.result.input

type Waiting = {readonly command: Command; readonly settle: (outcome: Outcome) => void}

function pageTools(client: () => EngineClient, emit: () => FakeEngine['emit'], asks: readonly string[]) {
  const waiting = new Map<string, Waiting>()
  const ask = async (command: Command): Promise<unknown> => {
    const {focusedTabId} = await client().tabs.list({sessionId: SESSION})
    if (focusedTabId === null) throw new Error('the demo page is not open in the widget')
    const requestId = crypto.randomUUID()
    const answered = Promise.withResolvers<Outcome>()
    waiting.set(requestId, {command, settle: answered.resolve})
    emit()(CONTROL, {type: 'command', tabId: focusedTabId, requestId})
    const outcome = await answered.promise.finally(() => waiting.delete(requestId))
    if (outcome.type === 'failure') throw new Error(outcome.message)
    return outcome.result.value
  }
  const tools = Object.fromEntries(
    Operations.map((operation): [string, FakeTool] => {
      const name = `${PAGE_TOOL_PREFIX}${operation.name}`
      const run = (input: unknown) =>
        ask({
          action: operation.action.parse({...Object(input), type: operation.name}),
          agentId: AGENT,
          timeoutMs: TIMEOUT_MS,
        })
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

export type StartedDemo = {readonly finished: Promise<void>; readonly stop: () => void}

export async function startDemo(script: DemoScript, widget: HTMLElement): Promise<StartedDemo> {
  const holder: {engine: FakeEngine | undefined} = {engine: undefined}
  const engine = (): FakeEngine => {
    if (holder.engine === undefined) throw new Error('the demo engine is not started')
    return holder.engine
  }
  const client = (): EngineClient => createORPCClient<EngineClient>(engine().connection.link)
  const page = pageTools(client, () => engine().emit, script.asks)
  holder.engine = createFakeEngine({
    simulation: true,
    tokensPerSecond: TOKENS_PER_SECOND,
    sessions: [{id: SESSION, title: script.session}],
    tools: page.tools,
    plugins: {[Page.id]: page.handlers},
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
    ],
  })
  const {createConciv} = await import('@conciv/app')
  const conciv = createConciv({
    settings: {surface: 'dock', launcher: false},
    engine: OpaqueEngineRef.createInstance('v1', {
      apiBase: engine().apiBase,
      connection: engine().connection,
      history: createMemoryHistory({initialEntries: [`/panel/${SESSION}?open=true`]}),
      drive: true,
    }),
  })
  await conciv.mount(widget)
  const ports = engine().drive()
  const [driver, ui] = await Promise.all([connectDriver(ports.backend), connectUi(ports.ui)])
  const playing = new AbortController()
  const finished = script.play({driver, ui: ui.client, signal: playing.signal})
  return {
    finished,
    stop: () => {
      void finished.catch(() => undefined)
      playing.abort()
      ui.close()
      void driver.close().catch(() => undefined)
      conciv.unmount()
      engine().dispose()
    },
  }
}
