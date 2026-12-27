import {Duration, Effect} from 'effect'
import {EvlogError} from 'evlog'
import {sessionErrors} from '@conciv/errors'
import type {SessionId} from '@conciv/protocol/schema/session-id'
import * as Job from '../job.js'
import * as Session from '../session.js'
import type {Caller, Recovery} from './recovery.js'

export const UNREAD_HUB_JOB_KEEP = Duration.minutes(10)

type Notice = {readonly description: string; readonly text: string; readonly metadata: Record<string, unknown>}

const CHAT: Caller = {origin: 'chat', client: null, clientSession: null, browserTabId: null}

function readOwner(recovery: Recovery): Caller {
  return (recovery.kind === 'codemode' || recovery.kind === 'page-queue') && recovery.caller !== undefined
    ? recovery.caller
    : CHAT
}

export function ownedBy(recovery: Recovery, caller: Caller): boolean {
  const owner = readOwner(recovery)
  if (owner.origin !== 'hub' || caller.origin !== 'hub') return owner.origin !== 'hub' && caller.origin !== 'hub'
  return owner.client === caller.client && owner.clientSession === caller.clientSession
}

function sessionGone(error: unknown): boolean {
  return EvlogError.isEvlogError(error) && error.code === sessionErrors.NOT_FOUND.code
}

const pendingRow = Effect.fn('Job.pendingRow')(function* (notificationID: string) {
  const jobs = yield* Job.Service
  return (yield* jobs.pendingBackground).find((row) => row.notificationID === notificationID)
})

export const deliver = Effect.fn('Job.deliver')(
  function* (id: string, sessionID: SessionId, notice: (info: Job.Info) => Effect.Effect<Notice, EvlogError>) {
    const jobs = yield* Job.Service
    const sessions = yield* Session.Service
    const {info} = yield* jobs.wait({id})
    if (info === undefined || info.notificationID === undefined) return
    const notificationID = info.notificationID
    const row = yield* pendingRow(notificationID)
    if (row === undefined) return
    if (readOwner(row.recovery).origin === 'hub')
      return yield* Effect.sleep(UNREAD_HUB_JOB_KEEP).pipe(Effect.andThen(jobs.completeBackground(notificationID)))
    if (info.status === 'cancelled') return
    yield* sessions.wait(sessionID)
    if ((yield* pendingRow(notificationID)) === undefined) return
    yield* sessions.synthetic({id: notificationID, sessionID, ...(yield* notice(info))})
    yield* jobs.completeBackground(notificationID)
  },
  Effect.catchIf(sessionGone, () => Effect.void),
)
