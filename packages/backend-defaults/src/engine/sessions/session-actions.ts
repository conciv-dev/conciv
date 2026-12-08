import {eq} from 'drizzle-orm'
import {Effect} from 'effect'
import type {UnitRuntime} from '@internal/log/server'
import type {ChatPlane} from '../../backend-defaults.js'
import {drafts, SessionInboxTable} from '../../db/schema.js'
import {sessions} from '@conciv/backend-app-api/core/session/sql'
import type {RowStore} from '../../db/connection.js'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {Bus, KV, SessionEvent, SessionSchema} from '@conciv/backend-app-api'
import * as Job from '@conciv/backend-app-api/core/job'
import {runInOrder} from '../lib/shutdown.js'
import {removeInstructionEntries} from '../runtime/instruction-entries.js'
import {createRow, markNew, rowById, tombstoneRow, type FreshRowInput, type RowScope} from './session-rows.js'
import type {createSessionSearch} from './session-search.js'
import type {CoreRuntime} from '../runtime/scope-types.js'

type PluginHost = UnitRuntime<Bus.Interface | KV.Interface | Job.Interface>

type SessionRenaming = {
  store: RowStore
  search: Pick<ReturnType<typeof createSessionSearch>, 'retitle'>
  pluginHost: PluginHost
}

type SessionDeletion = {
  store: RowStore
  plane: Pick<ChatPlane, 'clear' | 'endRuns'>
  runtime: Pick<CoreRuntime, 'forSession'>
  pluginHost: PluginHost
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

export async function createChatSession(
  scope: RowScope,
  sessionId: SessionId = SessionId.create(scope.ids),
): Promise<{sessionId: SessionId}> {
  await createRow(scope, chatRow(scope, sessionId))
  await markNew(scope, sessionId)
  return {sessionId}
}

function cleanTitle(title: string): string {
  return title
    .replace(/\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

export async function renameSession(
  renaming: SessionRenaming,
  sessionId: SessionId,
  given: string,
): Promise<{title: string} | 'missing'> {
  const row = await rowById(renaming.store, sessionId)
  if (!row) return 'missing'
  const title = cleanTitle(given)
  await renaming.pluginHost.runUnit(
    'session.rename',
    renaming.store.db.update(sessions).set({title, updatedAt: Date.now()}).where(eq(sessions.id, sessionId)),
  )
  if (row.harnessSessionId !== null) await renaming.search.retitle(row.harnessKind, row.harnessSessionId, title)
  await renaming.pluginHost.runUnit(
    'session.rename',
    Bus.Service.use((bus) => bus.publish(SessionEvent.Renamed, {sessionID: SessionSchema.Id.make(sessionId), title})),
  )
  return {title}
}

const deletionFailed = 'conciv: deleting the session failed'

export async function deleteSession(deletion: SessionDeletion, sessionId: SessionId): Promise<void> {
  await deletion.runtime.forSession(sessionId).run.stop()
  await deletion.plane.endRuns(sessionId)
  await deletion.pluginHost.runUnit(
    'session.delete',
    Job.Service.use((jobs) => jobs.cancelSession(SessionSchema.Id.make(sessionId))),
  )
  await deletion.pluginHost.runUnit(
    'session.delete',
    KV.Service.use((kv) => removeInstructionEntries(kv, sessionId)),
  )
  await tombstoneRow(deletion.store, sessionId)
  const draftFailures = await deletion.pluginHost
    .runUnit(
      'session.delete',
      Effect.all([
        deletion.store.db.delete(drafts).where(eq(drafts.sessionId, sessionId)),
        deletion.store.db.delete(SessionInboxTable).where(eq(SessionInboxTable.session_id, sessionId)),
      ]),
    )
    .then(
      (): unknown[] => [],
      (failure: unknown) => [failure],
    )
  const publishFailures = await deletion.pluginHost
    .runUnit(
      'session.delete',
      Bus.Service.use((bus) =>
        bus
          .publish(SessionEvent.Deleted, {sessionID: SessionSchema.Id.make(sessionId)})
          .pipe(Effect.andThen(bus.remove(sessionId))),
      ),
    )
    .then(
      (): unknown[] => [],
      (failure: unknown) => [failure],
    )
  const cleanupFailures = await runInOrder([() => deletion.plane.clear(sessionId)], deletionFailed).then(
    (): unknown[] => [],
    (cleanup: unknown): unknown[] => (cleanup instanceof AggregateError ? cleanup.errors : [cleanup]),
  )
  const failures = [...draftFailures, ...publishFailures, ...cleanupFailures]
  if (failures.length === 0) return
  const [onlyFailure] = failures
  if (failures.length === 1 && cleanupFailures.length === 0) throw onlyFailure
  throw new AggregateError(failures, deletionFailed)
}
