import {Effect} from 'effect'
import {EvlogError} from 'evlog'
import {z} from 'zod'
import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import type * as Permission from '@conciv/protocol/schema/permission'
import * as Tool from '@conciv/protocol/schema/tool'
import type * as Session from '@conciv/protocol/schema/session'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {TabIdInput} from '@conciv/protocol/schema/browser-tab'
import {SizeSchema, ViewportStateSchema, type Size, type ViewportState} from './rpc.js'

const PERMISSION = 'viewport'

const ASKING_RULES: Permission.Rule[] = [{action: PERMISSION, resource: '*', effect: 'ask'}]

export type Target = {readonly sessionId: Session.Id; readonly tabId: BrowserTabId}

export type Dispatch = {
  readonly get: (target: Target) => Effect.Effect<ViewportState, EvlogError>
  readonly set: (target: Target, size: Size | null) => Effect.Effect<ViewportState, EvlogError>
}

const SetInput = z.object({
  tabId: TabIdInput,
  size: SizeSchema.nullable().describe(
    'the viewport size to show the page at, or null to show it at the real window size again',
  ),
})

function toolFailure(error: EvlogError) {
  const message = error.fix === undefined ? error.message : `${error.message} ${error.fix}`
  return Effect.fail(Tool.toolError({message, error, metadata: {code: error.code, fix: error.fix}}))
}

function confirmed(tool: Tool.Context, target: {readonly size: Size | null; readonly tabId: BrowserTabId}) {
  return tool.permission.assert({
    action: PERMISSION,
    resources: ['*'],
    save: ['*'],
    metadata: {tabId: target.tabId, ...(target.size === null ? {} : target.size)},
  })
}

export const register = Effect.fn('ViewportTools.register')(function* (
  ctx: Pick<Context, 'tool' | 'agent'>,
  page: Dispatch,
) {
  yield* ctx.agent.transform((editor) => editor.list().forEach((agent) => agent.permissions.push(...ASKING_RULES)))
  yield* ctx.tool.transform((editor) => {
    editor.namespace({
      name: PERMISSION,
      description:
        "Viewport emulation: show the user's own page at another viewport size, in their tab, with no iframe and no reload.",
    })
    editor.add({
      name: 'set',
      description:
        'Show the page at a viewport size, such as {width: 390, height: 844} for a phone, so it reflows as it would in a window that size. Pass size: null to put the page back at the real window size. The page keeps its state and its scroll position, and comes back at that size after a reload, until you or the user turn it off.',
      input: SetInput,
      output: ViewportStateSchema,
      options: {namespace: PERMISSION, permission: PERMISSION, codemode: false},
      execute: ({size, tabId}, tool) =>
        Effect.gen(function* () {
          const tab = yield* tool.tab.get(tabId)
          yield* confirmed(tool, {size, tabId: tab.id})
          return {output: yield* page.set({sessionId: tool.sessionId, tabId: tab.id}, size)}
        }).pipe(Effect.catchIf(EvlogError.isEvlogError, toolFailure)),
    })
  })
})
