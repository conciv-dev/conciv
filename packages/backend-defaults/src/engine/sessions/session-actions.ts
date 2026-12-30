import {eq} from 'drizzle-orm'
import {Log} from '@internal/log'
import {Cause, Effect} from 'effect'
import type {EvlogError} from 'evlog'
import type {ChatPlane} from '../../index.js'
import type {RowStore} from '../../db/connection.js'
import {causeFrom, engineErrors} from '@conciv/errors'
import type {SessionSearch} from './session-search.js'
import * as Job from '@conciv/backend-app-api/core/job'
import type {CoreRuntime} from '../runtime/scope-types.js'
import {releaseSessionImages} from '@conciv/home/state-dir'
import {drafts, SessionInboxTable} from '../../db/schema.js'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {sessions} from '@conciv/backend-app-api/core/session/sql'
import {removeInstructionEntries} from '../runtime/instruction-entries.js'
import {Bus, KV, SessionEvent, SessionSchema} from '@conciv/backend-app-api'
import {createRow, type FreshRowInput, markNew, rowById, type RowScope, tombstoneRow} from './session-rows.js'

type SessionRenaming = {
  store: RowStore
  search: Pick<SessionSearch, 'retitle'>
}

type SessionDeletion = {
  store: RowStore & Pick<RowScope, 'cwd'>
  plane: Pick<ChatPlane, 'clear' | 'endRuns'>
  runtime: Pick<CoreRuntime, 'forSession'>
}

function chatRow(scope: RowScope, sessionId: SessionId): FreshRowInput {
  return {
    id: sessionId,
    harnessSessionId: null,
    harnessKind: scope.harnessKind,
    origin: 'chat',
    title: null,
    model: null,
    usage: null,
    cwd: scope.cwd,
    deletedAt: null,
  }
}

export const createChatSession = Effect.fn('core.sessions.createChatSession')(function* (
  scope: RowScope,
  sessionId: SessionId = SessionId.create(scope.ids),
) {
  yield* createRow(scope, chatRow(scope, sessionId))
  yield* markNew(scope, sessionId)
  return {sessionId}
}, Effect.uninterruptible)

function cleanTitle(title: string): string {
  return title
    .replace(/\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

export const renameSession = Effect.fn('core.sessions.rename')(function* (
  renaming: SessionRenaming,
  sessionId: SessionId,
  given: string,
): Effect.fn.Return<'missing' | {title: string}, EvlogError, Bus.Interface> {
  const row = yield* rowById(renaming.store, sessionId)
  if (!row) return 'missing'
  const title = cleanTitle(given)
  yield* renaming.store.db
    .update(sessions)
    .set({title, updatedAt: Date.now()})
    .where(eq(sessions.id, sessionId))
    .pipe(Effect.mapError((cause) => engineErrors.SESSION_RENAME_FAILED(causeFrom(cause))))
  if (row.harnessSessionId !== null) yield* renaming.search.retitle(row.harnessKind, row.harnessSessionId, title)
  yield* Bus.Service.use((bus) =>
    bus.publish(SessionEvent.Renamed, {sessionID: SessionSchema.Id.make(sessionId), title}),
  )
  return {title}
}, Effect.uninterruptible)

export const deleteSession = Effect.fn('core.sessions.delete')(function* (
  deletion: SessionDeletion,
  sessionId: SessionId,
) {
  yield* deletion.runtime.forSession(sessionId).run.stop()
  yield* deletion.plane.endRuns(sessionId)
  const id = SessionSchema.Id.make(sessionId)
  yield* Job.Service.use((jobs) => jobs.cancelSession(id))
  yield* KV.Service.use((kv) => removeInstructionEntries(kv, sessionId))
  yield* tombstoneRow(deletion.store, sessionId)
  yield* releaseSessionImages(deletion.store.cwd, sessionId)
  const cleanup = yield* Effect.all({
    'drafts and inbox': Effect.exit(
      Effect.all([
        deletion.store.db.delete(drafts).where(eq(drafts.sessionId, sessionId)),
        deletion.store.db.delete(SessionInboxTable).where(eq(SessionInboxTable.session_id, sessionId)),
      ]),
    ),
    'session events': Effect.exit(
      Bus.Service.use((bus) =>
        bus.publish(SessionEvent.Deleted, {sessionID: id}).pipe(Effect.andThen(bus.remove(sessionId))),
      ),
    ),
    'chat history': Effect.exit(deletion.plane.clear(sessionId)),
  })
  const failures = Object.entries(cleanup).flatMap(([step, exit]) =>
    exit._tag === 'Failure' ? [{step, cause: exit.cause}] : [],
  )
  if (failures.length === 0) return
  const steps = failures.map(({step}) => step).join(', ')
  const cause = Cause.fromReasons(failures.flatMap<Cause.Reason<unknown>>((failure) => failure.cause.reasons))
  yield* Log.error('Session cleanup failed after deletion.', {sessionId, steps, cause})
  return yield* Effect.fail(engineErrors.SESSION_CLEANUP_FAILED({steps, internal: {failures}}))
}, Effect.uninterruptible)
