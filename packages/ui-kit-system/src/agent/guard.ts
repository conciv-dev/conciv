import type {ActResult, AgentStep} from './agent.js'

type GuardedAct = (steps: AgentStep[], guard: () => boolean, callId?: string) => Promise<ActResult>

export type {GuardedAct}
