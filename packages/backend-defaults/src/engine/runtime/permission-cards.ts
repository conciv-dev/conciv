import type {ToolDomain} from '../../index.js'
import type {ConcivDb} from '../../db/connection.js'
import type {HarnessPermissionAsk, HarnessPermissionVerdict} from '@conciv/types/harness-types'
import {SessionId, type BrowserTabId, type PermissionRule} from '@conciv/types/chat-types'
import {
  Agent,
  Bus,
  Database,
  EventJournal,
  Instructions,
  KV,
  Permission,
  Plugin,
  SessionSchema,
  Tool,
  ToolRuntime,
} from '@conciv/backend-app-api'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {CodeModeCatalog, CodeModeInstructions, InstructionState, SkillInstructions} from '../../index.js'
import {Effect, Layer, Option, Schema} from 'effect'
import * as Identifier from '@conciv/protocol/schema/identifier'
import {instructionsErrors, permissionErrors} from '@conciv/errors'
import {EvlogError} from 'evlog'
import {once} from 'es-toolkit'
import {storedSessionRules, type StoredRules} from '../sessions/session-rows.js'
import {loadInstructionEntries} from './instruction-entries.js'
import {Log} from '@internal/log'
import {contextUnitRuntime, type LogSettings} from '@internal/log/server'

const OUTSIDE_AGENT = 'outside-agent'

export type PermissionOutcome = 'replied' | 'foreign' | 'gone'

export type PermissionAnswer = (
  sessionId: SessionId,
  requestId: string,
  reply: Permission.Reply,
) => Promise<PermissionOutcome>

type CardDecision = {approvalId: string; reply: Permission.Reply}

const decodeRequestId = Schema.decodeUnknownOption(Permission.Id)

const NO_PLUGIN_TOOLS: PermissionRule[] = [
  {action: '*', resource: '*', effect: 'deny'},
  {action: 'execute', resource: '*', effect: 'allow'},
]

function sessionPermissions(sessionId: SessionId, stored: StoredRules): Effect.Effect<PermissionRule[]> {
  if (stored.readable) return Effect.succeed(stored.rules ?? [])
  return Log.warn('[core] the session has permission rules that cannot be read, so it is offered no plugin tools', {
    sessionId,
  }).pipe(Effect.as(NO_PLUGIN_TOOLS))
}

export function permissionSessions(db: ConcivDb) {
  return Layer.succeed(
    Permission.PermissionSessions,
    Permission.PermissionSessions.of({
      get: (sessionId) =>
        Effect.gen(function* () {
          const parsed = SessionId.safeParse(sessionId)
          if (!parsed.success) return undefined
          const stored = yield* storedSessionRules(db, parsed.data).pipe(Effect.orDie)
          if (stored === null) return undefined
          return {agent: Agent.defaultId, permissions: yield* sessionPermissions(parsed.data, stored)}
        }),
    }),
  )
}

function sessionRules(
  sessionId: SessionId,
): Effect.Effect<
  {agent: Agent.Id; agentRules: Permission.Ruleset; ownRules: Permission.Ruleset},
  never,
  Agent.Interface | Permission.SessionsInterface
> {
  return Effect.gen(function* () {
    const session = yield* (yield* Permission.PermissionSessions).get(SessionSchema.Id.make(sessionId))
    const agent = yield* (yield* Agent.Service).select(session?.agent)
    return {agent: agent.id, agentRules: agent.info?.permissions ?? [], ownRules: session?.permissions ?? []}
  })
}

export const sessionToolDomain = Effect.fn('core.permissions.toolDomain')(function* (
  sessionId: SessionId,
  browserTabId: BrowserTabId | null,
): Effect.fn.Return<
  ToolDomain,
  never,
  | Tool.Interface
  | Agent.Interface
  | Permission.Interface
  | Permission.SessionsInterface
  | Identifier.Maker
  | Tab.Interface
> {
  yield* Effect.annotateCurrentSpan({sessionId})
  const {agent, agentRules, ownRules} = yield* sessionRules(sessionId)
  const tools = yield* Tool.Service
  const tabs = yield* Tab.Service
  const tabOpen = yield* browserTabId === null
    ? tabs.list().pipe(Effect.map(({tabs: open}) => open.length > 0))
    : tabs.byId(browserTabId).pipe(
        Effect.as(true),
        Effect.catch(() => Effect.succeed(false)),
      )
  const tab: Permission.Ruleset = tabOpen
    ? (yield* tools.list()).flatMap((tool): Permission.Ruleset =>
        ToolRuntime.asksForTab(tool)
          ? [{action: tool.options?.permission ?? tool.id, resource: '*', effect: 'allow'}]
          : [],
      )
    : []
  return {
    snapshot: yield* tools.snapshot(Permission.merge(agentRules, tab, ownRules)),
    agent,
    ids: yield* Identifier.Service,
    permission: yield* Permission.Service,
  }
})

export const currentToolDomain = Effect.fn('core.permissions.currentToolDomain')(function* (
  sessionId: SessionId,
  browserTabId: BrowserTabId | null,
): Effect.fn.Return<
  ToolDomain,
  never,
  | Plugin.Interface
  | Tool.Interface
  | Agent.Interface
  | Permission.Interface
  | Permission.SessionsInterface
  | Identifier.Maker
  | Tab.Interface
> {
  yield* Effect.annotateCurrentSpan({sessionId})
  yield* Plugin.awaitActivation
  return yield* sessionToolDomain(sessionId, browserTabId)
})

export const defaultToolDomain = Effect.fn('core.permissions.defaultToolDomain')(function* (): Effect.fn.Return<
  ToolDomain,
  never,
  Plugin.Interface | Tool.Interface | Agent.Interface | Permission.Interface | Identifier.Maker
> {
  yield* Plugin.awaitActivation
  const agent = yield* (yield* Agent.Service).select()
  const snapshot = yield* (yield* Tool.Service).snapshot(Permission.merge(agent.info?.permissions ?? [], []))
  return {snapshot, agent: agent.id, ids: yield* Identifier.Service, permission: yield* Permission.Service}
})

function isMarker(value: unknown): value is Instructions.Unavailable | Instructions.Removed {
  return value === Instructions.unavailable || value === Instructions.removed
}

function observedValues(read: Instructions.ReadResult) {
  return Object.fromEntries(read.flatMap(({key, value}) => (isMarker(value) ? [] : [[key, value]])))
}

export const pluginInstructions = Effect.fn('core.instructions.load')(function* (
  sessionId: SessionId,
  reset: 'keep' | 'reset',
  inventory: CodeModeCatalog.Inventory | undefined,
) {
  yield* Effect.annotateCurrentSpan({sessionId})
  const db = (yield* Database.Service).db
  const bus = yield* Bus.Service
  const journal = yield* EventJournal.Service
  const units = contextUnitRuntime(yield* Effect.context<LogSettings.Interface>())
  const id = SessionSchema.Id.make(sessionId)
  const ruleset = yield* sessionRules(sessionId)
  const skills = yield* (yield* SkillInstructions.Service).load(Permission.merge(ruleset.agentRules, ruleset.ownRules))
  const entries = yield* loadInstructionEntries(yield* KV.Service, id)
  const instructions = Instructions.combine([CodeModeInstructions.make(inventory), skills, entries])
  const read = yield* Instructions.read(instructions)
  const {previewed, observation} = yield* db
    .transaction(() =>
      Effect.gen(function* () {
        const previewed = yield* InstructionState.preview(db, id, instructions, read)
        const observation = yield* InstructionState.observe(db, instructions, id)
        return {previewed, observation}
      }),
    )
    .pipe(
      Effect.catch((error) =>
        EvlogError.isEvlogError(error) && error.code === instructionsErrors.INITIALIZATION_BLOCKED.code
          ? Effect.fail(error)
          : Effect.die(error),
      ),
    )
  const commit = db.transaction(() =>
    Effect.gen(function* () {
      yield* InstructionState.commit(db, bus, instructions, observation)
      if (reset === 'reset') yield* InstructionState.advanceEpoch(db, id, yield* journal.latestSequence(id))
    }),
  )
  return {
    initial:
      reset === 'reset'
        ? Instructions.join(Instructions.renderInitial(instructions, observedValues(read)))
        : Instructions.join(previewed.initial),
    update: reset === 'reset' ? '' : previewed.update,
    told: once(() => units.runInCurrentUnit(commit.pipe(Effect.orDie))),
  }
})

function refused(message: string): HarnessPermissionVerdict {
  return {allowed: false, message}
}

export const askForHarness = Effect.fn('core.permissions.askForHarness')(function* (
  sessionId: SessionId,
  ask: HarnessPermissionAsk,
): Effect.fn.Return<HarnessPermissionVerdict, never, Permission.Interface> {
  yield* Effect.annotateCurrentSpan({sessionId})
  const asked = `${ask.action} ${ask.resources.join(', ')}`
  return yield* Permission.Service.use((permission) =>
    permission.assert({
      sessionId: SessionSchema.Id.make(sessionId),
      action: ask.action,
      resources: ask.resources,
      save: [],
      fallback: 'ask',
      metadata: ask.metadata,
      ...(ask.toolCallId === undefined ? {} : {source: {type: 'tool', messageId: undefined, id: ask.toolCallId}}),
    }),
  ).pipe(
    Effect.as<HarnessPermissionVerdict>({allowed: true}),
    Effect.catch((error) => Effect.succeed(refused(error.message || `Permission denied: ${asked}`))),
    Effect.catchDefect((defect) =>
      Permission.isDeclined(defect) ? Effect.succeed(refused(`The user rejected ${asked}.`)) : Effect.die(defect),
    ),
  )
})

export const answerPermission = Effect.fn('core.permissions.answer')(function* (
  sessionId: SessionId,
  requestId: string,
  reply: Permission.Reply,
): Effect.fn.Return<PermissionOutcome, never, Permission.Interface> {
  yield* Effect.annotateCurrentSpan({sessionId})
  const permission = yield* Permission.Service
  const id = decodeRequestId(requestId)
  if (Option.isNone(id)) return 'gone'
  const request = yield* permission.get(id.value)
  if (request === undefined) return 'gone'
  const owner: string = request.sessionId
  if (owner !== sessionId) return 'foreign'
  return yield* permission.reply({requestId: id.value, reply}).pipe(
    Effect.map((): PermissionOutcome => 'replied'),
    Effect.catch((error) =>
      error.code === permissionErrors.REQUEST_NOT_FOUND.code
        ? Effect.succeed<PermissionOutcome>('gone')
        : Effect.die(error),
    ),
  )
})

export const assertOutsideAgent = Effect.fn('core.permissions.assertOutsideAgent')(function* ({
  sessionId,
  client,
  browserTabId,
}: {
  sessionId: SessionId
  client: string
  browserTabId: BrowserTabId | null
}): Effect.fn.Return<void, EvlogError, Permission.Interface> {
  yield* Effect.annotateCurrentSpan({sessionId, client})
  const permission = yield* Permission.Service
  const resource = browserTabId === null ? client : `${client} in ${browserTabId}`
  yield* permission.assert({
    sessionId: SessionSchema.Id.make(sessionId),
    action: OUTSIDE_AGENT,
    resources: [resource],
    save: [resource],
    fallback: 'ask',
    metadata: {client, browserTabId},
  })
})

export async function decidePermissionCard(
  deps: {answer: PermissionAnswer; cancelDead: (sessionId: SessionId) => Promise<void>},
  sessionId: SessionId,
  decision: CardDecision,
): Promise<boolean> {
  const outcome = await deps.answer(sessionId, decision.approvalId, decision.reply)
  if (outcome === 'gone') await deps.cancelDead(sessionId)
  return outcome === 'replied'
}
