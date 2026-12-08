import type {SessionId} from '@conciv/types/chat-types'
import type {EngineStaleness} from '@conciv/protocol'
import type {ChatPlane} from '../../backend-defaults.js'
import {sessionRunEvent, type ChatEvent} from '@conciv/types/chat-event-types'
import type {EngineRuntime} from '../lib/logging.js'
import type {SessionPrimitives} from './primitives.js'
import {readMirroredCall, type OutsideCalls} from './outside-calls.js'
import type {CoreRuntime, EngineScope, SessionScope} from './scope-types.js'
import {Log} from '@internal/log'

export type CoreRuntimeDeps = {
  primitives: SessionPrimitives
  plane: ChatPlane
  model: (sessionId: SessionId) => Promise<string | null>
  staleness: () => Promise<EngineStaleness>
  interruptIdle: (sessionId: SessionId, stopped: boolean) => Promise<boolean>
  cancelCodeModeJobs: (sessionId: SessionId) => Promise<boolean>
  outsideCalls: OutsideCalls
  runtime: EngineRuntime
}

function makeEngineScope(deps: CoreRuntimeDeps): EngineScope {
  return {
    staleness: deps.staleness,
  }
}

function makeSessionScope(deps: CoreRuntimeDeps, id: SessionId): SessionScope {
  const {stream} = deps.primitives
  return {
    id,
    stream: {
      publish: (chunk) => stream.publish(id, chunk),
      listen: (onChunk) => stream.listen(id, onChunk),
      events: (signal) =>
        caughtUpThenLive(
          stream.events(id, signal),
          async () => [
            ...(await deps.plane.catchUp(id)),
            ...(await deps.runtime.runUnit('session.subscribe', deps.outsideCalls.running(id))),
          ],
          deps.runtime,
        ),
    },
    asks: {ui: () => deps.plane.askUi(id)},
    history: {
      messages: () => deps.plane.history(id),
      hydrate: (window) => deps.plane.hydrate(id, window),
    },
    run: {
      stop: async (runIds) => {
        const outside = (runIds ?? []).flatMap((runId) => readMirroredCall(runId) ?? [])
        if (outside.length > 0 && outside.length === runIds?.length)
          return {ok: true, stopped: await deps.runtime.runUnit('session.stop', deps.outsideCalls.stop(id, outside))}
        const {stopped} = await deps.plane.stop(id, runIds)
        const interrupted = await deps.interruptIdle(id, stopped)
        const cancelled = await deps.cancelCodeModeJobs(id)
        return {ok: true, stopped: stopped || interrupted || cancelled}
      },
      compact: async () => {
        await deps.interruptIdle(id, true)
        await deps.plane.compact(id)
      },
      live: () => deps.plane.live(id),
      record: (chunks) => deps.plane.record(id, chunks),
    },
  }
}

async function* caughtUpThenLive(
  live: AsyncGenerator<ChatEvent>,
  missed: () => Promise<ChatEvent[]>,
  runtime: EngineRuntime,
): AsyncGenerator<ChatEvent> {
  const first = live.next()
  const caught = await missed().catch((error: unknown): ChatEvent[] => {
    void runtime.runUnit(
      'session.subscribe',
      Log.error('[core] reading what a new subscriber missed failed', {cause: error}),
    )
    return []
  })
  yield* caught
  const opened = await first
  if (opened.done === true) return
  if (!announcedAgain(opened.value, caught)) yield opened.value
  yield* live
}

function announcedAgain(event: ChatEvent, caught: ChatEvent[]): boolean {
  const runId = sessionRunEvent.parse(event)?.runId
  return runId !== undefined && caught.some((missed) => sessionRunEvent.parse(missed)?.runId === runId)
}

export function makeCoreRuntime(deps: CoreRuntimeDeps): CoreRuntime {
  const engine = makeEngineScope(deps)
  return {forSession: (id) => makeSessionScope(deps, id), engine}
}
