import {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {randomUUID} from 'node:crypto'
import type {Maker} from '@conciv/protocol/schema/identifier'
import type {DeclaredMcpServer} from '../runtime/mcp-servers.js'
import {catalogError, causeFrom, engineErrors} from '@conciv/errors'
import type {HarnessConnectContext} from '@conciv/types/harness-types'
import {HarnessSessionId, type SessionId} from '@conciv/types/chat-types'
import type {ServerHarness as ServerConfig} from '@conciv/types/harness-types'
import {createTtySessions, type PtySize, type TtySession} from './pty-sessions.js'

const RESUMED_BANNER = '\u001b[2m─ conciv: resumed session ─\u001b[0m'

type PersistentPtyInfo = {id: string; sessionId: SessionId; size: PtySize; busy: boolean}

type ServerHarness = Omit<ServerConfig, 'transcriptExists'> & {
  transcriptExists?: (token: HarnessSessionId) => Effect.Effect<boolean, EvlogError>
}
type TtyLauncher = NonNullable<ServerHarness['ttyCommand']>

type CreateInput = {sessionId: SessionId; size?: PtySize; model?: string}

type PersistentPtyDeps = {
  harness: (sessionId: SessionId) => Effect.Effect<ServerHarness, EvlogError>
  sessions: {
    resumeToken: (id: SessionId) => Effect.Effect<HarnessSessionId | null, EvlogError>
    recordToken: (id: SessionId, token: HarnessSessionId) => Effect.Effect<void, EvlogError>
    model: (id: SessionId) => Effect.Effect<string | null, EvlogError>
  }
  cwd: string
  stateDir: string
  mcpUrl: () => string | null
  mcpServers: Effect.Effect<readonly DeclaredMcpServer[], EvlogError>
  env: Readonly<Record<string, string>>
  ids: Maker
}

export type PersistentPtys = ReturnType<typeof createPersistentPtys>

function ownerKey(harnessId: string, token: HarnessSessionId | null): string {
  return `${harnessId}:${token ?? ''}`
}

function describePty(session: TtySession, sessionId: SessionId): PersistentPtyInfo {
  return {id: session.id, sessionId, size: session.size(), busy: session.busy()}
}

export function createPersistentPtys(deps: PersistentPtyDeps) {
  const ttys = createTtySessions({env: deps.env, ids: deps.ids})
  const failed = (cause: unknown) => catalogError(cause) ?? engineErrors.TERMINAL_CREATE_FAILED(causeFrom(cause))
  const live = Effect.fn('core.pty.live')(function* (
    sessionId: SessionId,
  ): Effect.fn.Return<TtySession | undefined, EvlogError> {
    const owner = ownerKey((yield* deps.harness(sessionId)).id, yield* deps.sessions.resumeToken(sessionId))
    const alive = ttys.get(sessionId)
    if (alive === undefined || alive.owner === owner) return alive
    ttys.close(sessionId)
    return undefined
  })

  const mintToken = Effect.fn('core.pty.mintToken')(function* (
    sessionId: SessionId,
  ): Effect.fn.Return<{token: HarnessSessionId; minted: boolean}, EvlogError> {
    const existing = yield* deps.sessions.resumeToken(sessionId)
    if (existing) return {token: existing, minted: false}
    const token = HarnessSessionId.parse(randomUUID())
    yield* deps.sessions.recordToken(sessionId, token)
    return {token, minted: true}
  })

  const resizeTo = (session: TtySession, size: PtySize | undefined): void => {
    if (size) session.resize(size.cols, size.rows)
  }

  const connectContext = Effect.fn('core.pty.connectContext')(function* (
    input: CreateInput,
    harness: ServerHarness,
    {token, minted}: {token: HarnessSessionId; minted: boolean},
  ): Effect.fn.Return<HarnessConnectContext, EvlogError> {
    return {
      cwd: deps.cwd,
      stateDir: deps.stateDir,
      concivSessionId: input.sessionId,
      harnessSessionId: token,
      resume: !minted && (!harness.transcriptExists || (yield* harness.transcriptExists(token))),
      model: input.model ?? (yield* deps.sessions.model(input.sessionId)),
      mcpUrl: deps.mcpUrl(),
      mcpServers: (yield* deps.mcpServers).map(({server}) => server),
    }
  })

  const spawnFresh = Effect.fn('core.pty.spawnFresh')(function* (
    input: CreateInput,
    harness: ServerHarness,
    command: TtyLauncher,
  ): Effect.fn.Return<TtySession, EvlogError> {
    const owner = yield* mintToken(input.sessionId)
    const context = yield* connectContext(input, harness, owner)
    const launch = yield* Effect.try({try: () => command(context), catch: failed})
    const session = yield* ttys.launch(input.sessionId, launch, deps.cwd, ownerKey(harness.id, owner.token), input.size)
    if (context.resume) session.inject(RESUMED_BANNER)
    return session
  })

  const opened = Effect.fn('core.pty.opened')(function* (
    input: CreateInput,
    harness: ServerHarness,
    command: TtyLauncher,
  ): Effect.fn.Return<TtySession, EvlogError> {
    const alive = yield* live(input.sessionId)
    if (alive === undefined || alive.exited() !== null) return yield* spawnFresh(input, harness, command)
    yield* Effect.try({try: () => resizeTo(alive, input.size), catch: failed})
    return alive
  })

  const create = Effect.fn('core.pty.create')(function* (
    input: CreateInput,
    origin: string | null,
  ): Effect.fn.Return<PersistentPtyInfo | null, EvlogError> {
    const harness = yield* deps.harness(input.sessionId)
    const command = harness.ttyCommand
    if (command === undefined) return null
    const session = yield* opened(input, harness, command)
    if (!session.admitted.includes(origin)) session.admitted = [...session.admitted, origin]
    return describePty(session, input.sessionId)
  }, Effect.uninterruptible)

  const admitted = (ptyId: string, origin: string | null): TtySession | undefined => {
    const session = ttys.find(ptyId)
    return session?.admitted.includes(origin) === true ? session : undefined
  }

  return {create, find: ttys.find, admitted, shutdown: ttys.shutdown}
}
