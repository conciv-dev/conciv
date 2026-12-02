import {UiAgent, type AgentOutcome, type AgentRequest} from '@conciv/protocol/ui-agent'
import type {FakeAgentChange, FakeAgentResult, FakePluginHandler} from './fake-types.js'

type Publish = (type: string, data: Record<string, unknown>) => void

type Pending = {readonly tabId: string; readonly answered: PromiseWithResolvers<AgentOutcome>}

export function createUiAgent(publish: Publish) {
  const pending = new Map<string, Pending>()
  const results: FakeAgentResult[] = []
  const unread: FakeAgentChange[] = []
  const waiting: ((change: FakeAgentChange) => void)[] = []
  const handlers: Readonly<Record<string, FakePluginHandler>> = {
    result: (input) => {
      const {requestId, outcome} = UiAgent.methods.result.input.parse(input)
      const call = pending.get(requestId)
      if (call === undefined) return
      pending.delete(requestId)
      results.push({requestId, tabId: call.tabId, outcome})
      call.answered.resolve(outcome)
    },
    allow: (input) => {
      UiAgent.methods.allow.input.parse(input)
      return true
    },
    changed: (input) => {
      const {tabId, change, callId} = UiAgent.methods.changed.input.parse(input)
      const recorded: FakeAgentChange = callId === undefined ? {tabId, change} : {tabId, change, callId}
      const next = waiting.shift()
      if (next === undefined) unread.push(recorded)
      else next(recorded)
    },
  }
  const call = ({tabId, request}: {tabId: string; request: AgentRequest}): Promise<AgentOutcome> => {
    const requestId = crypto.randomUUID()
    const answered = Promise.withResolvers<AgentOutcome>()
    pending.set(requestId, {tabId, answered})
    publish(`rpc.${UiAgent.id}.call`, {requestId, tabId, request})
    return answered.promise
  }
  const nextChange = (): Promise<FakeAgentChange> => {
    const first = unread.shift()
    return first === undefined
      ? new Promise((resolve) => {
          waiting.push(resolve)
        })
      : Promise.resolve(first)
  }
  return {handlers, call, nextChange, results: (): readonly FakeAgentResult[] => [...results]}
}
