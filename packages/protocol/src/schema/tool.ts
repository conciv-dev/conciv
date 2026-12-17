import {Effect, JsonSchema, Schema} from 'effect'
import type {StandardSchemaV1} from '@standard-schema/spec'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type * as Agent from './agent.js'
import type * as Permission from './permission.js'
import type {BrowserTab} from './browser-tab.js'
import type * as Session from './session.js'
import type * as SessionMessage from './session-message.js'

export type Metadata = Readonly<Record<string, any>>

export const CallId = Schema.String.pipe(Schema.brand('Tool.CallID'))
export type CallId = typeof CallId.Type

export type Origin = 'hub' | 'mcp' | 'chat'

export type Caller = {
  readonly origin: Origin
  readonly client: string | null
  readonly clientSession: string | null
  readonly browserTabId: BrowserTabId | null
}

export interface Context {
  readonly sessionId: Session.Id
  readonly agent: Agent.Id
  readonly messageId: SessionMessage.Id | undefined
  readonly id: CallId
  /** @remarks The run this call belongs to, the id `chat.stop` takes to end this call alone: the mirror id of an outside call, else the run id of the chat turn. */
  readonly runId: string
  readonly origin: Origin
  readonly client: string | null
  readonly clientSession: string | null
  readonly browserTabId: BrowserTabId | null
  readonly progress: (update: Metadata) => Effect.Effect<void>
  readonly permission: CallPermission
  readonly cancel?: Effect.Effect<void>
  /** @remarks The browser tab the call runs in, resolved by the platform; set only for a tool whose options declare `inTab`. */
  readonly tab?: BrowserTab
}

export interface CallPermission {
  readonly assert: (input: Permission.Ask) => Effect.Effect<void, Error>
}

export interface TabContext extends Context {
  readonly tab: BrowserTab
}

export interface Namespace {
  readonly name: string
  readonly description: string
}

interface BaseOptions {
  readonly namespace?: string
  readonly permission?: string
  /**
   * @remarks The tool runs in a browser tab. The platform adds an optional `tabId` to the input the agent
   * sees, picks the tab (the one named, else `browserTabId`, the tab the call came from, else the visible tab the user focused last),
   * fails the call when there is none, and calls
   * `execute` with the input without `tabId` and the tab on `context.tab`.
   */
  readonly inTab?: boolean
}

export type Options = BaseOptions &
  (
    | {
        readonly codemode?: true
        readonly pinned?: boolean
      }
    | {
        readonly codemode: boolean
        readonly pinned?: never
      }
  )

export type ValueSchema<A = unknown> = Schema.Codec<A, any> | StandardSchemaV1<any, A> | JsonSchema.JsonSchema

type InputValue<S> = 0 extends 1 & S
  ? any
  : S extends Schema.Codec<infer A, any>
    ? A
    : S extends StandardSchemaV1<any, infer A>
      ? A
      : unknown
type OutputValue<S> = S extends undefined
  ? never
  : S extends Schema.Codec<infer A, any>
    ? A
    : S extends StandardSchemaV1<infer A, any>
      ? A
      : any

export const Error = Schema.TaggedStruct('Tool.Error', {
  message: Schema.String,
  error: Schema.optional(Schema.Defect()),
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
})
export type Error = typeof Error.Type & globalThis.Error

export const makeError = (fields: Omit<typeof Error.Type, '_tag'>): Error =>
  Object.assign(new globalThis.Error(fields.message), Error.make(fields), {name: 'Tool.Error'})

export function toolError(input: Omit<typeof Error.Type, '_tag'>): Error {
  const fields: typeof Error.Type = {...input, _tag: 'Tool.Error'}
  return Object.assign(new globalThis.Error(input.message), fields, {name: 'Tool.Error'})
}

export const isToolError = Schema.is(Error)

export interface TextContent extends Schema.Schema.Type<typeof TextContent> {}
export const TextContent = Schema.Struct({
  type: Schema.Literal('text'),
  text: Schema.String,
}).annotate({identifier: 'Tool.TextContent'})

export interface FileContent extends Schema.Schema.Type<typeof FileContent> {}
export const FileContent = Schema.Struct({
  type: Schema.Literal('file'),
  uri: Schema.String,
  mime: Schema.String,
  name: Schema.optional(Schema.String),
}).annotate({identifier: 'Tool.FileContent'})

export const Content = Schema.Union([TextContent, FileContent])
  .pipe(Schema.toTaggedUnion('type'))
  .annotate({identifier: 'Tool.Content'})
export type Content = Schema.Schema.Type<typeof Content>

export interface Result<Output extends ValueSchema<any> | undefined = ValueSchema<any> | undefined> {
  readonly output?: OutputValue<Output>
  readonly content?: string | ReadonlyArray<Content>
  readonly metadata?: Metadata
}

export type ExecuteContext<InTab extends boolean> = [InTab] extends [true] ? TabContext : Context

export type Info<
  Input extends ValueSchema<any> = ValueSchema<any>,
  Output extends ValueSchema<any> | undefined = ValueSchema<any> | undefined,
  InTab extends boolean = boolean,
> = {
  readonly name: string
  readonly input: Input
  readonly description: string
  execute(input: InputValue<Input>, context: ExecuteContext<InTab>): Effect.Effect<Result<Output>, Error>
  readonly output?: Output
} & Placement<InTab>

export type Placement<InTab extends boolean> = [InTab] extends [true]
  ? {readonly options: Options & {readonly inTab: true}}
  : {readonly options?: Options & {readonly inTab?: InTab}}
