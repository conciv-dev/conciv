import {ORPCError} from '@orpc/server'
import {Definition, Operations, type Command, type Operation, type Outcome} from '@conciv/protocol/page'
import type {BrowserTab, BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import type {FakePluginHandler, FakeTool} from './fake-types.js'

const CONTROL = `rpc.${Definition.id}.control` as const

const PAGE_REPLY_MS = 5000

const AGENT_ID = 'build'

const ENGINE_ONLY = ['tabs.list', 'queue', 'queue_async']

type Emit = (type: `rpc.${string}`, data: Record<string, unknown>) => void

type PageDeps = {
  readonly list: (sessionId: string) => BrowserTabList
  readonly emit: Emit
}

type Pending = {
  readonly sessionId: string
  readonly tabId: string
  readonly command: Command
  readonly settle: (outcome: Outcome) => void
}

function pickTab(list: BrowserTabList): BrowserTab | undefined {
  return list.tabs.find((tab) => tab.id === list.focusedTabId) ?? list.tabs.find((tab) => tab.visible) ?? list.tabs[0]
}

function readTimeout(action: Command['action']): number {
  if ((action.type === 'wait' || action.type === 'hmr') && action.timeout !== undefined) return action.timeout + 1000
  return PAGE_REPLY_MS
}

function readFields(input: unknown): object {
  return typeof input === 'object' && input !== null ? input : {}
}

export function createPage(deps: PageDeps) {
  const pending = new Map<string, Pending>()
  const owned = (input: {readonly sessionId: string; readonly tabId: string; readonly requestId: string}) => {
    const call = pending.get(input.requestId)
    return call?.sessionId === input.sessionId && call.tabId === input.tabId ? call : undefined
  }
  const handlers: Readonly<Record<string, FakePluginHandler>> = {
    command: (input) => {
      const call = owned(Definition.methods.command.input.parse(input))
      if (call === undefined) throw new ORPCError('UNAVAILABLE', {message: 'Page request is no longer available.'})
      return call.command
    },
    result: (input) => {
      const answer = Definition.methods.result.input.parse(input)
      owned(answer)?.settle(answer.outcome)
    },
    'captures.list': () => ({captures: [], cssBundles: {}}),
  }
  const dispatch = async (sessionId: string, tab: BrowserTab, command: Command, signal: AbortSignal) => {
    const requestId = crypto.randomUUID()
    const settled = Promise.withResolvers<Outcome>()
    const cancel = (): void => deps.emit(CONTROL, {type: 'cancel', tabId: tab.id, requestId})
    const timer = setTimeout(() => {
      cancel()
      settled.reject(
        new Error(
          `[page.timeout] page.${command.action.type} did not finish within ${command.timeoutMs / 1000} seconds; its outcome is unknown.`,
        ),
      )
    }, command.timeoutMs)
    const stop = (): void => {
      cancel()
      settled.reject(new Error('[page.stopped] the run stopped before the page answered'))
    }
    signal.addEventListener('abort', stop, {once: true})
    pending.set(requestId, {sessionId, tabId: tab.id, command, settle: settled.resolve})
    deps.emit(CONTROL, {type: 'command', tabId: tab.id, requestId})
    try {
      return await settled.promise
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      pending.delete(requestId)
    }
  }
  const run = async (sessionId: string, operation: Operation, input: unknown, signal: AbortSignal) => {
    if (operation.name === 'tabs.list') return deps.list(sessionId)
    if (ENGINE_ONLY.includes(operation.name)) throw new Error(`the fake engine does not play page.${operation.name}`)
    const action = operation.action.parse({...readFields(input), type: operation.name})
    const tab = pickTab(deps.list(sessionId))
    if (tab === undefined)
      throw new Error(
        '[page.disconnected] No page is open in this session. Ask the user to open the page with the conciv panel.',
      )
    const command: Command = {action, agentId: AGENT_ID, timeoutMs: readTimeout(action)}
    const outcome = await dispatch(sessionId, tab, command, signal)
    if (outcome.type === 'failure') throw new Error(`[page.${outcome.code}] ${outcome.message}`)
    return operation.output.parse(outcome.result.value)
  }
  const tool = (sessionId: string, name: string, signal: AbortSignal): FakeTool | undefined => {
    const operation = Operations.find((entry) => `page_${entry.name}` === name)
    return operation === undefined ? undefined : {run: (input) => run(sessionId, operation, input, signal)}
  }
  return {handlers, tool}
}
