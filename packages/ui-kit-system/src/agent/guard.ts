import type {ActResult, AgentStep} from './agent.js'

type GuardedAct = (steps: AgentStep[], guard: () => boolean) => Promise<ActResult>

export type {GuardedAct}
