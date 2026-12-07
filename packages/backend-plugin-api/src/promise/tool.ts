import type {SessionId} from '@conciv/types/chat-types'
import type * as Permission from '@conciv/protocol/schema/permission'
import type * as Tool from '@conciv/protocol/schema/tool'
import type {Hooks, Transform} from './registration.js'

export type {CallId, Error, Metadata, Options, Result} from '@conciv/protocol/schema/tool'
export {isToolError, toolError} from '@conciv/protocol/schema/tool'

export interface CallPermission {
  readonly assert: (input: typeof Permission.Ask.Encoded) => Promise<void>
}

export interface ToolContext extends Omit<Tool.Context, 'progress' | 'cancel' | 'permission'> {
  readonly signal: AbortSignal
  readonly progress: (update: Tool.Metadata) => Promise<void>
  readonly permission: CallPermission
}

export interface TabToolContext extends ToolContext {
  readonly tab: NonNullable<ToolContext['tab']>
}

export type Info<
  Input extends Tool.ValueSchema = Tool.ValueSchema,
  Output extends Tool.ValueSchema | undefined = Tool.ValueSchema | undefined,
  InTab extends boolean = boolean,
> = Omit<Tool.Info<Input, Output>, 'execute' | 'options'> &
  Tool.Placement<InTab> & {
    execute(
      input: Parameters<Tool.Info<Input, Output>['execute']>[0],
      context: [InTab] extends [true] ? TabToolContext : ToolContext,
    ): Promise<Tool.Result<Output>>
  }

type Mutable<Value> = {-readonly [Key in keyof Value]: Value[Key]}

export interface ToolEditor {
  list(): readonly (Info & {readonly id: string})[]
  get(id: string): (Info & {readonly id: string}) | undefined
  namespace(namespace: Tool.Namespace): void
  add<Input extends Tool.ValueSchema, Output extends Tool.ValueSchema | undefined, InTab extends boolean = false>(
    tool: Info<Input, Output, InTab>,
  ): void
  update(id: string, update: (tool: Mutable<Info>) => void): void
  remove(id: string): void
}

interface ToolHooks {
  readonly 'execute.before': {
    tool: string
    readonly sessionId: SessionId
    readonly agent: string
    /** @remarks Not implemented yet. Always undefined in this version. */
    readonly messageId: string | undefined
    readonly id: Tool.CallId
    input: unknown
  }
  readonly 'execute.after': {
    readonly tool: string
    readonly sessionId: SessionId
    readonly agent: string
    /** @remarks Not implemented yet. Always undefined in this version. */
    readonly messageId: string | undefined
    readonly id: Tool.CallId
    readonly input: unknown
  } & (
    | {
        readonly status: 'completed'
        result: Tool.Result
      }
    | {
        readonly status: 'error'
        error: Tool.Error
      }
  )
}

export interface ToolDomain {
  readonly transform: Transform<ToolEditor>
  readonly reload: () => Promise<void>
  readonly list: () => Promise<readonly (Info & {readonly id: string})[]>
  readonly hook: Hooks<ToolHooks>
}
