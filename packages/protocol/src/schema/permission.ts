import {Schema} from 'effect'
import {optional} from '../schema.js'
import {ephemeral, inventory} from './event.js'
import type {Maker} from './identifier.js'
import {SessionId} from './session-id.js'
import {statics} from '../schema.js'

export const Id = Schema.String.check(Schema.isStartingWith('per')).pipe(
  Schema.brand('Permission.ID'),
  Schema.annotate({identifier: 'Permission.ID'}),
  statics((schema) => ({create: (ids: Maker) => schema.make('per_' + ids.ascending())})),
)
export type Id = typeof Id.Type

export const Source = Schema.Union([
  Schema.Struct({
    type: Schema.Literal('tool'),
    messageId: Schema.UndefinedOr(Schema.String),
    id: Schema.String,
  }),
]).annotate({identifier: 'Permission.Source'})
export type Source = typeof Source.Type

const RequestFields = {
  sessionId: SessionId,
  action: Schema.String,
  resources: Schema.Array(Schema.String),
  save: Schema.Array(Schema.String).pipe(optional),
  metadata: Schema.Record(Schema.String, Schema.Unknown).pipe(optional),
  source: Source.pipe(optional),
  message: Schema.String.pipe(optional),
}

export const Request = Schema.Struct({
  id: Id,
  ...RequestFields,
}).annotate({identifier: 'Permission.Request'})
export interface Request extends Schema.Schema.Type<typeof Request> {}

export const Reply = Schema.Literals(['once', 'always', 'reject']).annotate({identifier: 'Permission.Reply'})
export type Reply = typeof Reply.Type

export const Ask = Schema.Struct({
  action: RequestFields.action,
  resources: RequestFields.resources,
  save: RequestFields.save,
  metadata: RequestFields.metadata,
  fallback: Schema.Literal('ask').pipe(Schema.optional),
}).annotate({identifier: 'Permission.Ask'})
export interface Ask extends Schema.Schema.Type<typeof Ask> {}

const Asked = ephemeral({type: 'permission.asked', schema: Request.fields})
const Replied = ephemeral({
  type: 'permission.replied',
  schema: {
    sessionId: SessionId,
    requestId: Id,
    reply: Reply,
  },
})
const Cancelled = ephemeral({type: 'permission.cancelled', schema: {sessionId: SessionId, requestId: Id}})
export const Event = {Asked, Replied, Cancelled, Definitions: inventory(Asked, Replied, Cancelled)}

export const Effect = Schema.Literals(['allow', 'deny', 'ask']).annotate({identifier: 'Permission.Effect'})
export type Effect = typeof Effect.Type

export interface Rule extends Schema.Schema.Type<typeof Rule> {}
export const Rule = Schema.Struct({
  action: Schema.String,
  resource: Schema.String,
  effect: Effect,
}).annotate({identifier: 'Permission.Rule'})

export const Ruleset = Schema.Array(Rule).annotate({identifier: 'Permission.Ruleset'})
export type Ruleset = typeof Ruleset.Type
