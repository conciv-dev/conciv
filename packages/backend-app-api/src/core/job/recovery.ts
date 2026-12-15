import {Effect, Schema} from 'effect'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {BrowserTabId} from '@conciv/types/chat-types'
import type {Caller as ToolCaller} from '@conciv/protocol/schema/tool'

const Shell = Schema.Struct({
  kind: Schema.Literal('shell'),
  sessionID: SessionId,
  shellID: Schema.String,
  command: Schema.String,
})
const Image = Schema.Struct({
  kind: Schema.Literal('image'),
  sessionID: SessionId,
  path: Schema.String,
  model: Schema.String,
})
const subagent = {
  kind: Schema.Literal('subagent'),
  childSessionID: SessionId,
  agent: Schema.String,
  description: Schema.String,
}

export const Caller: Schema.Codec<ToolCaller, unknown> = Schema.Struct({
  origin: Schema.Literals(['chat', 'mcp', 'hub']),
  client: Schema.NullOr(Schema.String),
  clientSession: Schema.NullOr(Schema.String).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  browserTabId: Schema.NullOr(
    Schema.String.pipe(Schema.refine((value): value is BrowserTabId => BrowserTabId.safeParse(value).success)),
  ).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
})
export type Caller = ToolCaller

const CodeMode = Schema.Struct({
  kind: Schema.Literal('codemode'),
  sessionID: SessionId,
  jobID: Schema.String,
  caller: Schema.optionalKey(Caller),
})
const PageQueue = Schema.Struct({
  kind: Schema.Literal('page-queue'),
  sessionID: SessionId,
  queueId: Schema.String,
  caller: Schema.optionalKey(Caller),
})
const OutstandingItem = Schema.Union([
  Shell,
  Image,
  CodeMode,
  PageQueue,
  Schema.Struct({...subagent, sessionID: SessionId}),
])
export type OutstandingItem = typeof OutstandingItem.Type

export const RecoverySchema = Schema.Union([
  CodeMode,
  PageQueue,
  Shell,
  Image,
  Schema.Struct({
    ...subagent,
    parentSessionID: SessionId,
    outstanding: Schema.optionalKey(Schema.Array(OutstandingItem)),
  }),
])

export type Recovery = typeof RecoverySchema.Type
