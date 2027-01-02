import {z} from 'zod'
import type {Log} from 'evlog'
import {Mutex} from 'es-toolkit'
import {EvlogError} from 'evlog'
import {agentErrors, toolErrors} from '@conciv/errors'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {usePluginClient} from '../app/engine-provider.js'
import {usePluginAttachment} from '../runtime/plugin/attachment.js'
import {createContext, onCleanup, type ParentProps, useContext} from 'solid-js'
import {AgentActionSchema, type AgentOutcome, type AgentRequest, UiAgent} from '@conciv/protocol/ui-agent'
import {
  type ActResult,
  AgentRegistryProvider,
  createAgent,
  createHistory,
  createRegistry,
  type HistoryEntry,
  type ObservedChange,
} from '@conciv/ui-kit-system/agent'

type HistoryRequest = Extract<AgentRequest, {type: 'history'}>

type QueryRequest = Extract<AgentRequest, {type: 'query'}>

type OpenCall = {readonly controller: AbortController; readonly callId: string | undefined}

type UiAgentHostContext = {
  serve: (input: {tabId: string}) => () => void
  ownComposer: (input: {element: Element}) => () => void
  sending: () => boolean
}

const UiAgentContext = createContext<UiAgentHostContext>()

export const SENDS_AS_YOU = 'Sends this message as you'

const toJson = (value: unknown) => z.json().parse(JSON.parse(JSON.stringify(value ?? null)))

const messageFrom = (error: unknown) => (error instanceof Error ? error.message : String(error))

const jsonFields = ({value, previous}: {value: unknown; previous: unknown}) => ({
  ...(value !== undefined && {value: toJson(value)}),
  ...(previous !== undefined && {previous: toJson(previous)}),
})

function ownedSpan({
  entries,
  position,
  owns,
}: {
  entries: readonly HistoryEntry[]
  position: number
  owns: (entry: HistoryEntry) => boolean
}) {
  const before = entries.slice(0, position).findLastIndex((entry) => !owns(entry))
  const after = entries.slice(position).findIndex((entry) => !owns(entry))
  return {low: before + 1, high: after === -1 ? entries.length : position + after}
}

function logChange({change}: {change: ObservedChange}, log: Log) {
  log[change.source === 'agent' ? 'info' : 'debug']({
    message: 'a component changed',
    action: 'agent',
    ref: change.ref,
    component: change.component,
    label: change.label,
    key: change.key,
    source: change.source,
    reason: change.reason,
    value: change.value,
  })
}

function logAct({steps, result}: {steps: readonly {ref: string; action: string}[]; result: ActResult}, log: Log) {
  const failed = result.error && steps[result.error.step]
  log.info({
    message: result.ok ? 'an agent act ran' : 'an agent act failed',
    action: 'agent',
    steps: steps.map((step) => `${step.action} ${step.ref}`),
    refs: result.steps.map((step) => step.ref),
    ok: result.ok,
    ...(result.error && {failedStep: result.error.step, failedRef: failed?.ref, cause: result.error.message}),
  })
}

export function UiAgentHost(props: ParentProps) {
  const log = useLog()
  const rpc = usePluginClient().rpc(UiAgent)
  const calls = new Map<string, OpenCall>()
  const registry = createRegistry()
  const composers = new Set<Element>()
  const sendingCalls = new Set<string>()

  const isOwnComposer = ({parts}: {parts: readonly {el: Element}[]}) =>
    parts.some((part) => [...composers].some((composer) => composer.contains(part.el)))

  const heard: typeof registry = {
    ...registry,
    listen: ({listener, live}) =>
      registry.listen({
        live,
        listener: (change, parts) => {
          if (!isOwnComposer({parts})) listener(change, parts)
        },
      }),
  }

  const ownComposer = ({element}: {element: Element}) => {
    composers.add(element)
    return () => {
      composers.delete(element)
    }
  }

  const onOwnComposer = ({ref}: {ref: string}) =>
    registry
      .elementsOf(ref)
      .some((el) => [...composers].some((composer) => (composer.closest('form') ?? composer).contains(el)))

  const sending = () => sendingCalls.size > 0

  const requestFor = (callId: string | undefined) =>
    [...calls].find(([, call]) => callId !== undefined && call.callId === callId)?.[0]

  const {agent, guarded} = createAgent({
    registry: heard,
    refusedArgs: ({ref, action, args, expected}) =>
      log.warn({
        message: 'an agent step named arguments a component refused',
        action: 'agent',
        ref,
        step: action,
        expected,
        args: args.map(toJson),
      }),
    allow: async (action, {signal, callId}) => {
      if (callId !== undefined) sendingCalls.delete(callId)
      const requestId = requestFor(callId)
      if (requestId === undefined) {
        log.warn({
          message: 'an agent step asked to run outside a call, so it did not',
          action: 'agent',
          ref: action.ref,
        })
        throw agentErrors.OUTSIDE_CALL({action: action.action, ref: action.ref})
      }
      const answer = await rpc
        .allow({requestId, action: AgentActionSchema.parse({...action, args: action.args.map(toJson)})}, {signal})
        .catch((error: unknown) => {
          if (!signal.aborted)
            log.warn({message: 'the engine did not answer an agent step', action: 'agent', cause: error})
          throw agentErrors.ENGINE_SILENT({action: action.action, ref: action.ref})
        })
      if (answer.answer === 'yes') {
        if (callId !== undefined && onOwnComposer({ref: action.ref})) sendingCalls.add(callId)
        return true
      }
      if (answer.answer === 'no' && answer.by === 'person') return false
      if (answer.answer === 'no') throw new Error(`The app refused ${action.action} on ${action.ref}.`)
      if (answer.answer === 'ended') {
        log.warn({
          message: 'the call that asked about an agent step ended before the person answered',
          action: 'agent',
          ref: action.ref,
          ended: answer.ended,
        })
        throw agentErrors.CALL_ENDED({action: action.action, ref: action.ref, ended: answer.ended})
      }
      throw new Error(answer.message)
    },
  })
  const callsOfEntry = new Map<string, Set<string | undefined>>()
  const lastEntry = () => history.entries().slice(0, history.position()).at(-1)
  const noteCall = ({before, change}: {before: HistoryEntry | undefined; change: ObservedChange}) => {
    const entry = lastEntry()
    if (entry === undefined || entry === before || change.source !== 'agent') return
    callsOfEntry.set(entry.id, new Set([...(callsOfEntry.get(entry.id) ?? []), change.callId]))
    const ids = new Set(history.entries().map((each) => each.id))
    callsOfEntry.forEach((_calls, id) => {
      if (!ids.has(id)) callsOfEntry.delete(id)
    })
  }
  const tracked: typeof heard = {
    ...heard,
    listen: ({listener, live}) =>
      heard.listen({
        live,
        listener: (change, parts) => {
          if (registry.read().entries.get(change.ref)?.offLimits) return
          const before = lastEntry()
          listener(change, parts)
          noteCall({before, change})
        },
      }),
  }
  const history = createHistory({agent: {...agent, registry: tracked}, guarded})

  const historyStep = async (request: HistoryRequest) => {
    log.info({message: 'the agent moved through the history', action: 'agent', op: request.op})
    const own = new Set(request.own)
    const owns = (entry: HistoryEntry) => {
      if (entry.source !== 'agent') return true
      const made = callsOfEntry.get(entry.id)
      return made !== undefined && [...made].every((callId) => callId !== undefined && own.has(callId))
    }
    const entries = history.entries()
    if (request.op === 'entries') return entries.map((entry) => (owns(entry) ? entry : {...entry, otherSession: true}))
    if (request.op === 'seek') {
      const span = ownedSpan({entries, position: history.position(), owns})
      if (request.to < span.low || request.to > span.high)
        throw toolErrors.HISTORY_SEEK_NOT_OWN({to: request.to, low: span.low, high: span.high})
      return history.seek(request.to, {callId: request.callId})
    }
    if (request.op === 'undoSource') {
      const others = entries
        .slice(0, history.position())
        .filter((entry) => !entry.reverted && entry.source === request.source && !owns(entry))
      if (others.length > 0) throw toolErrors.HISTORY_UNDO_NOT_OWN({source: request.source, count: others.length})
      return history.undoSource(request.source, {callId: request.callId})
    }
    const others = entries.filter((entry) => !owns(entry))
    if (others.length > 0) throw toolErrors.HISTORY_CLEAR_NOT_OWN({count: others.length})
    history.clear()
    callsOfEntry.clear()
    return null
  }

  const historyTurn = new Mutex()

  const historyOp = async (request: HistoryRequest) => {
    if (request.op === 'entries') return historyStep(request)
    await historyTurn.acquire()
    try {
      return await historyStep(request)
    } finally {
      historyTurn.release()
    }
  }

  const query = async ({request, signal}: {request: QueryRequest; signal: AbortSignal}) => {
    const input = {
      text: request.text,
      within: request.within,
      kind: request.kind,
      closed: request.closed,
      from: request.from,
    }
    const found = await agent.query(input, {signal, callId: request.callId})
    log.info({
      message: 'an agent query ran',
      action: 'agent',
      ...input,
      matches: Array.isArray(found) ? found.length : 0,
      ...(!Array.isArray(found) && {cause: found.error}),
    })
    return found
  }

  const perform = async ({request, signal}: {request: AgentRequest; signal: AbortSignal}): Promise<unknown> => {
    if (request.type === 'snapshot') return agent.snapshot()
    if (request.type === 'query') return query({request, signal})
    if (request.type === 'history') return historyOp(request)
    const result = await agent
      .act({steps: request.steps}, {signal, callId: request.callId})
      .finally(() => sendingCalls.delete(request.callId))
    logAct({steps: request.steps, result}, log)
    return result
  }

  const outcomeFor = async (input: {request: AgentRequest; signal: AbortSignal}) => {
    try {
      return {type: 'success', value: toJson(await perform(input))} satisfies AgentOutcome
    } catch (error) {
      if (EvlogError.isEvlogError(error))
        return {
          type: 'failure',
          message: error.message,
          code: error.code,
          ...(error.fix === undefined ? {} : {fix: error.fix}),
        } satisfies AgentOutcome
      return {type: 'failure', message: messageFrom(error)} satisfies AgentOutcome
    }
  }

  const answer = async ({requestId, request}: {requestId: string; request: AgentRequest}) => {
    const controller = new AbortController()
    calls.set(requestId, {
      controller,
      callId: request.type === 'snapshot' ? undefined : request.callId,
    })
    const outcome = await outcomeFor({request, signal: controller.signal})
    calls.delete(requestId)
    await rpc
      .result({requestId, outcome})
      .catch((error: unknown) =>
        rpc.result({requestId, outcome: {type: 'failure', message: messageFrom(error)}}).then(() =>
          log.warn({
            message: 'the widget sent a failure for an answer it could not send',
            action: 'agent',
            cause: error,
          }),
        ),
      )
      .catch((error: unknown) =>
        log.warn({message: 'the widget could not answer the engine', action: 'agent', cause: error}),
      )
  }

  const sendChange = async ({tabId, change}: {tabId: string; change: ObservedChange}) => {
    const {callId, ...observed} = change
    const {value, previous, ...rest} = observed
    const sent = {tabId, change: {...rest, ...jsonFields({value, previous})}}
    await rpc.changed(callId === undefined ? sent : {...sent, callId})
  }

  const serve = ({tabId}: {tabId: string}) => {
    const stopCalls = rpc.events.on('call', (event) => {
      const call = UiAgent.events.call.schema.safeParse(event.data)
      if (!call.success || call.data.tabId !== tabId) return
      void answer({requestId: call.data.requestId, request: call.data.request})
    })
    const stopCancels = rpc.events.on('cancel', (event) => {
      const cancel = UiAgent.events.cancel.schema.safeParse(event.data)
      if (!cancel.success || cancel.data.tabId !== tabId) return
      calls.get(cancel.data.requestId)?.controller.abort()
    })
    const stopChanges = agent.subscribe((change) => {
      sendChange({tabId, change}).catch((error: unknown) =>
        log.warn({message: 'the widget could not send a change to the engine', action: 'agent', cause: error}),
      )
    })
    return () => {
      stopCalls()
      stopCancels()
      stopChanges()
      calls.forEach((call) => call.controller.abort())
    }
  }

  const stopLogging = heard.listen({listener: (change) => logChange({change}, log)})

  onCleanup(() => {
    stopLogging()
    calls.forEach((call) => call.controller.abort())
    calls.clear()
    history.destroy()
    agent.destroy()
  })

  return (
    <UiAgentContext.Provider value={{serve, ownComposer, sending}}>
      <AgentRegistryProvider registry={registry}>{props.children}</AgentRegistryProvider>
    </UiAgentContext.Provider>
  )
}

export function UiAgentTab() {
  const host = useContext(UiAgentContext)
  const tabId = usePluginAttachment().browserTab.id
  if (host) onCleanup(host.serve({tabId}))
  return null
}

export function useOwnComposer() {
  const host = useContext(UiAgentContext)
  return ({element}: {element: Element}) => {
    if (host) onCleanup(host.ownComposer({element}))
  }
}

export function useAgentSending() {
  const host = useContext(UiAgentContext)
  return () => host?.sending() === true
}
