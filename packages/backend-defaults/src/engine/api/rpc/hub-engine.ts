import {Effect} from 'effect'
import * as Tab from '@conciv/backend-app-api/core/tab'
import type {SessionId} from '@conciv/types/chat-types'
import type {RpcContext} from '@conciv/types/rpc-types'
import {readProject} from '../../lib/project.js'
import type {HubEngine} from '../hub-tools.js'
import {listJobs, waitJobs} from './jobs.js'
import {admitOutsideCall, type RpcDeps} from './mount.js'
import {describeCode, discoverCode, executeCode} from './router.js'
import {rpcSessionMeta} from './sessions.js'

export function makeHubEngine(deps: RpcDeps, headers: Record<string, string>, origin: string): HubEngine {
  const context: RpcContext = {origin, callerOrigin: null, engineCaller: false, headers}
  const admit = (sessionId: SessionId, signal: AbortSignal) =>
    Effect.runPromise(admitOutsideCall(deps, context, deps.runtime.forSession(sessionId), 'code.discover'), {signal})
  return {
    describe: (signal) => describeCode(deps, context, signal),
    execute: (input, signal) => executeCode(deps, context, {...input, procedure: 'code.execute'}, signal),
    discover: async (input, signal) => {
      if (input.sessionId !== undefined) await admit(input.sessionId, signal)
      return discoverCode(deps, context, input, signal)
    },
    startedJobs: async (sessionId, toolCallIds) =>
      (await deps.pluginHost.runPromise(listJobs(sessionId, toolCallIds))).map((job) => job.id),
    waitJobs: (ids, waitMs) => deps.pluginHost.runPromise(waitJobs(ids, waitMs)),
    project: () => readProject(deps.project),
    openSessions: () => deps.pluginHost.runPromise(Tab.Service.use((tabs) => tabs.sessions())),
    sessionMeta: (sessionId) => rpcSessionMeta(deps.chat, sessionId),
    browserTabs: (sessionId) => deps.pluginHost.runPromise(Tab.Service.use((tabs) => tabs.list(sessionId))),
    refusal: (client) => deps.hub.refusal(client),
  }
}
