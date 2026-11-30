import {implement, type AnyRouter} from '@orpc/server'
import {RPCHandler} from '@orpc/server/message-port'
import {simulationErrors} from '@conciv/errors'
import {contractError} from '@conciv/protocol'
import {
  backendContract,
  dispatchHandshake,
  SemanticSnapshotSchema,
  SIMULATION_ERROR_STATUS,
  uiContract,
  UiStateSchema,
  WidgetDrive,
  type FinishReason,
  type HandshakeParams,
  type Item,
  type LlmNotification,
  type ModelRequest,
  type ProviderInvocation,
  type UiCapability,
  type WidgetOutcome,
  type WidgetRequest,
} from '@conciv/protocol/simulation'
import {channel} from './fake-channel.js'
import type {FakeReply} from './fake-types.js'

const BACKEND_CAPABILITIES = [
  'llm.subscribe',
  'llm.request',
  'llm.chunk',
  'llm.finish',
  'llm.disconnect',
  'llm.pending',
]

const WIDGET_CAPABILITIES: readonly UiCapability[] = [
  'ui.type',
  'ui.press',
  'ui.enter',
  'ui.arrow',
  'ui.focus',
  'ui.click',
  'ui.click.semantic',
  'ui.matches',
  'ui.state',
  'ui.snapshot',
]

const CALL: `rpc.${typeof WidgetDrive.id}.call` = `rpc.${WidgetDrive.id}.call`

const DISCONNECTED = 'Simulated model provider disconnected'

type Publish = (type: string, data: Record<string, unknown>) => void

type Invocation = ProviderInvocation & {
  readonly items: Item[]
  readonly answered: PromiseWithResolvers<readonly FakeReply[]>
}

type Call = {readonly signal?: AbortSignal | undefined}

function textReplies(items: readonly Item[], reason: FinishReason): FakeReply[] {
  const ends = reason !== 'tool-calls'
  const replies = items.reduce<FakeReply[]>((built, item) => {
    const last = built.at(-1)
    if (item.type === 'textDelta' && last?.kind === 'text')
      return [...built.slice(0, -1), {...last, text: `${last.text}${item.text}`}]
    if (item.type === 'textDelta') return [...built, {kind: 'text', text: item.text, ends: false}]
    if (item.type === 'reasoningDelta') return [...built, {kind: 'thinking', text: item.text}]
    if (item.type === 'toolCall') return [...built, {kind: 'execute', id: item.id, name: item.name, input: item.input}]
    return built
  }, [])
  const last = replies.at(-1)
  if (!ends) return replies
  if (last?.kind === 'text') return [...replies.slice(0, -1), {...last, ends: true}]
  return [...replies, {kind: 'text', text: '', ends: true}]
}

function handshake(role: 'backend' | 'ui', version: string, capabilities: readonly string[]) {
  return ({input}: {input: HandshakeParams}) => {
    const outcome = dispatchHandshake({role, server: {name: 'conciv', version}, capabilities}, input)
    if (outcome.type === 'accepted') return outcome.response
    throw contractError(outcome.refusal, {})
  }
}

function serve(router: AnyRouter): MessagePort {
  const {port1, port2} = new MessageChannel()
  new RPCHandler(router, {errorStatusMap: SIMULATION_ERROR_STATUS}).upgrade(port1)
  port1.start()
  return port2
}

function invocationNotFound(id: string): never {
  throw contractError(simulationErrors.INVOCATION_NOT_FOUND({id}), {})
}

export function createSimulation(version: string, publish: Publish) {
  const invocations = new Map<string, Invocation>()
  const requests = channel<LlmNotification>()
  const widget = new Map<string, (outcome: WidgetOutcome) => void>()
  const counter = {next: 1}
  const take = (id: string): Invocation => {
    const invocation = invocations.get(id) ?? invocationNotFound(id)
    invocations.delete(id)
    return invocation
  }
  const ask = (request: ModelRequest, signal: AbortSignal): Promise<readonly FakeReply[]> => {
    const id = `inv_${counter.next}`
    counter.next += 1
    const invocation: Invocation = {id, request, items: [], answered: Promise.withResolvers()}
    invocations.set(id, invocation)
    requests.push({method: 'llm.request', params: {id, request}})
    signal.addEventListener('abort', () => invocations.delete(id), {once: true})
    return invocation.answered.promise
  }
  const forward = async <T>(parse: (value: unknown) => T, request: WidgetRequest, call: Call): Promise<T> => {
    const requestId = crypto.randomUUID()
    const answered = Promise.withResolvers<WidgetOutcome>()
    widget.set(requestId, answered.resolve)
    call.signal?.addEventListener('abort', () => widget.delete(requestId), {once: true})
    publish(CALL, {requestId, request})
    const outcome = await answered.promise.finally(() => widget.delete(requestId))
    if (outcome.type === 'failure')
      throw contractError(simulationErrors.UI_ACTION_FAILED({message: outcome.message}), {})
    return parse(outcome.value)
  }
  const unsupported = (name: string): never => {
    throw contractError(simulationErrors.UI_ACTION_FAILED({message: `the widget does not support ${name}`}), {})
  }
  const backend = implement(backendContract)
  const backendRouter = backend.router({
    handshake: backend.handshake.handler(handshake('backend', version, BACKEND_CAPABILITIES)),
    llm: {
      subscribe: backend.llm.subscribe.handler(async function* ({signal}) {
        const live = requests.read(signal)
        const waiting = [...invocations.values()]
        for (const {id, request} of waiting) yield {method: 'llm.request' as const, params: {id, request}}
        yield* live
      }),
      pending: backend.llm.pending.handler(() => ({
        invocations: [...invocations.values()].map(({id, request}) => ({id, request})),
      })),
      chunk: backend.llm.chunk.handler(({input}) => {
        const invocation = invocations.get(input.id) ?? invocationNotFound(input.id)
        invocation.items.push(...input.items)
        return {ok: true as const}
      }),
      finish: backend.llm.finish.handler(({input}) => {
        const invocation = take(input.id)
        invocation.answered.resolve(textReplies(invocation.items, input.reason))
        return {ok: true as const}
      }),
      disconnect: backend.llm.disconnect.handler(({input}) => {
        take(input.id).answered.resolve([{kind: 'failAfter', message: DISCONNECTED}])
        return {ok: true as const}
      }),
    },
    tool: {
      register: backend.tool.register.handler(() => unsupported('tool.register')),
      update: backend.tool.update.handler(() => unsupported('tool.update')),
      finish: backend.tool.finish.handler(() => unsupported('tool.finish')),
      fail: backend.tool.fail.handler(() => unsupported('tool.fail')),
    },
  })
  const ui = implement(uiContract)
  const state = (value: unknown) => UiStateSchema.parse(value)
  const snapshot = (value: unknown) => SemanticSnapshotSchema.parse(value)
  const matched = (value: unknown) => value === true
  const uiRouter = ui.router({
    handshake: ui.handshake.handler(handshake('ui', version, WIDGET_CAPABILITIES)),
    ui: {
      state: ui.ui.state.handler(({signal}) => forward(state, {type: 'ui.state'}, {signal})),
      snapshot: ui.ui.snapshot.handler(({signal}) => forward(snapshot, {type: 'ui.snapshot'}, {signal})),
      matches: ui.ui.matches.handler(({input, signal}) => forward(matched, {type: 'ui.matches', ...input}, {signal})),
      type: ui.ui.type.handler(({input, signal}) => forward(state, {type: 'ui.type', ...input}, {signal})),
      press: ui.ui.press.handler(({input, signal}) => forward(state, {type: 'ui.press', ...input}, {signal})),
      enter: ui.ui.enter.handler(({signal}) => forward(state, {type: 'ui.enter'}, {signal})),
      arrow: ui.ui.arrow.handler(({input, signal}) => forward(state, {type: 'ui.arrow', ...input}, {signal})),
      focus: ui.ui.focus.handler(({input, signal}) => forward(state, {type: 'ui.focus', ...input}, {signal})),
      click: ui.ui.click.handler(({input, signal}) => forward(state, {type: 'ui.click', ...input}, {signal})),
      capture: ui.ui.capture.handler(() => unsupported('ui.capture')),
      recording: {finish: ui.ui.recording.finish.handler(() => unsupported('ui.recording.finish'))},
      mouse: ui.ui.mouse.handler(() => unsupported('ui.mouse')),
      resize: ui.ui.resize.handler(() => unsupported('ui.resize')),
    },
  })
  return {
    ask,
    drive: () => ({backend: serve(backendRouter), ui: serve(uiRouter)}),
    plugin: {
      result: (input: unknown): void => {
        const parsed = WidgetDrive.methods.result.input.parse(input)
        widget.get(parsed.requestId)?.(parsed.outcome)
      },
    },
    end: () => requests.end(),
  }
}
