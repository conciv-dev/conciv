import {log} from 'evlog'
import {z} from 'zod'
import {onCleanup, type ParentProps} from 'solid-js'
import {
  AgentRegistryProvider,
  createAgent,
  createHistory,
  createRegistry,
  type ActResult,
  type ObservedChange,
} from '@conciv/ui-kit-system/agent'
import {AgentActionSchema, UiAgent, type AgentOutcome, type AgentRequest} from '@conciv/protocol/ui-agent'
import {useAppData} from '../app/context.js'
import {usePluginAttachment} from '../runtime/plugin/attachment.js'

type HistoryRequest = Extract<AgentRequest, {type: 'history'}>

type QueryRequest = Extract<AgentRequest, {type: 'query'}>

type Running = {readonly requestId: string; readonly callId: string | undefined}

const toJson = (value: unknown) => z.json().parse(JSON.parse(JSON.stringify(value ?? null)))

const messageFrom = (error: unknown) => (error instanceof Error ? error.message : String(error))

function logChange({change}: {change: ObservedChange}) {
  log.info({
    action: 'agent',
    message: 'a component changed',
    ref: change.ref,
    component: change.component,
    label: change.label,
    key: change.key,
    source: change.source,
    reason: change.reason,
    value: change.value,
  })
}

function logAct({steps, result}: {steps: readonly {ref: string; action: string}[]; result: ActResult}) {
  const failed = result.error && steps[result.error.step]
  log.info({
    action: 'agent',
    message: result.ok ? 'an agent act ran' : 'an agent act failed',
    steps: steps.map((step) => `${step.action} ${step.ref}`),
    refs: result.steps.map((step) => step.ref),
    ok: result.ok,
    ...(result.error && {failedStep: result.error.step, failedRef: failed?.ref, error: result.error.message}),
  })
}

export function UiAgentHost(props: ParentProps) {
  const client = useAppData().client
  const rpc = client.rpc(UiAgent)
  const tabId = usePluginAttachment().browserTab.id
  const owner: {turn: Promise<unknown>; running: Running | undefined; calls: Map<string, AbortController>} = {
    turn: Promise.resolve(),
    running: undefined,
    calls: new Map(),
  }
  const registry = createRegistry()
  const {agent, guarded} = createAgent({
    registry,
    allow: async (action, {signal}) => {
      const requestId = owner.running?.requestId
      if (requestId === undefined) {
        log.warn({
          action: 'agent',
          message: 'an agent step asked to run outside a call, so it did not',
          ref: action.ref,
        })
        return false
      }
      return rpc
        .allow({requestId, action: AgentActionSchema.parse({...action, args: action.args.map(toJson)})}, {signal})
        .catch((error: unknown) => {
          if (!signal.aborted) log.warn({action: 'agent', message: 'the engine did not answer an agent step', error})
          return false
        })
    },
  })
  const history = createHistory({agent, guarded})

  const inTurn = <T,>({requestId, callId, run}: {requestId: string; callId?: string; run: () => Promise<T>}) => {
    const next = owner.turn.then(async () => {
      owner.running = {requestId, callId}
      try {
        return await run()
      } finally {
        owner.running = undefined
      }
    })
    owner.turn = next.catch(() => undefined)
    return next
  }

  const historyOp = async (request: HistoryRequest) => {
    log.info({action: 'agent', message: `history ${request.op}`, op: request.op})
    if (request.op === 'entries') return history.entries()
    if (request.op === 'seek') return history.seek(request.to)
    if (request.op === 'undoSource') return history.undoSource(request.source)
    history.clear()
    return null
  }

  const query = async (request: QueryRequest) => {
    const input = {
      text: request.text,
      within: request.within,
      kind: request.kind,
      closed: request.closed,
      from: request.from,
    }
    const found = await agent.query(input)
    log.info({
      action: 'agent',
      message: 'an agent query ran',
      ...input,
      matches: Array.isArray(found) ? found.length : 0,
      ...(!Array.isArray(found) && {error: found.error}),
    })
    return found
  }

  const perform = ({
    requestId,
    request,
    signal,
  }: {
    requestId: string
    request: AgentRequest
    signal: AbortSignal
  }): Promise<unknown> => {
    if (request.type === 'snapshot') return Promise.resolve(agent.snapshot())
    if (request.type === 'query') return query(request)
    if (request.type === 'history') return inTurn({requestId, run: () => historyOp(request)})
    return inTurn({
      requestId,
      callId: request.callId,
      run: async () => {
        const result = await agent.act({steps: request.steps}, {signal, callId: request.callId})
        logAct({steps: request.steps, result})
        return result
      },
    })
  }

  const outcomeFor = async (input: {requestId: string; request: AgentRequest; signal: AbortSignal}) => {
    try {
      return {type: 'success', value: toJson(await perform(input))} satisfies AgentOutcome
    } catch (error) {
      return {type: 'failure', message: messageFrom(error)} satisfies AgentOutcome
    }
  }

  const answer = async ({requestId, request}: {requestId: string; request: AgentRequest}) => {
    const controller = new AbortController()
    owner.calls.set(requestId, controller)
    const outcome: AgentOutcome = await outcomeFor({requestId, request, signal: controller.signal})
    owner.calls.delete(requestId)
    if (controller.signal.aborted) return
    await rpc
      .result({requestId, outcome})
      .catch((error: unknown) => log.warn({action: 'agent', message: 'the widget could not answer the engine', error}))
  }

  const stopCalls = rpc.events.on('call', (event) => {
    const call = UiAgent.events.call.schema.safeParse(event.data)
    if (!call.success || call.data.tabId !== tabId) return
    void answer({requestId: call.data.requestId, request: call.data.request})
  })

  const stopCancels = rpc.events.on('cancel', (event) => {
    const cancel = UiAgent.events.cancel.schema.safeParse(event.data)
    if (!cancel.success || cancel.data.tabId !== tabId) return
    owner.calls.get(cancel.data.requestId)?.abort()
  })

  const stopLogging = registry.listen({listener: (change) => logChange({change})})

  const sendChange = async (change: ObservedChange) => {
    const callId = change.source === 'agent' ? owner.running?.callId : undefined
    const sent = {tabId, change: {...change, value: toJson(change.value), previous: toJson(change.previous)}}
    await rpc.changed(callId === undefined ? sent : {...sent, callId})
  }

  const stopChanges = agent.subscribe((change) => {
    sendChange(change).catch((error: unknown) =>
      log.warn({action: 'agent', message: 'the widget could not send a change to the engine', error}),
    )
  })

  onCleanup(() => {
    stopCalls()
    stopCancels()
    stopChanges()
    stopLogging()
    owner.calls.forEach((controller) => controller.abort())
    owner.calls.clear()
    history.destroy()
    agent.destroy()
  })

  return <AgentRegistryProvider registry={registry}>{props.children}</AgentRegistryProvider>
}
