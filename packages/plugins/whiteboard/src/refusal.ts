import type * as Permission from '@conciv/protocol/schema/permission'
import * as Tool from '@conciv/protocol/schema/tool'
import {Effect} from 'effect'
import {EvlogError} from 'evlog'

const CONFIRMED_TOOLS = [
  'whiteboard_canvas_delete',
  'whiteboard_canvas_clear',
  'whiteboard_comment_resolve',
  'whiteboard_comment_delete',
]

export const CONFIRMATION_RULES: Permission.Rule[] = CONFIRMED_TOOLS.map((action) => ({
  action,
  resource: '*',
  effect: 'ask',
}))

export function confirmed(action: string, metadata: Record<string, unknown>, tool: Pick<Tool.Context, 'permission'>) {
  return tool.permission.assert({action, resources: ['*'], save: ['*'], metadata})
}

export function toolEdge<Value>(work: Effect.Effect<Value, Tool.Error | EvlogError>) {
  return work.pipe(
    Effect.catchIf(EvlogError.isEvlogError, (error) =>
      Effect.fail(
        Tool.toolError({
          message: error.fix ? `${error.message}: ${error.fix}` : error.message,
          ...(error.code === undefined ? {} : {metadata: {code: error.code}}),
        }),
      ),
    ),
  )
}
