import {For, Show, splitProps, type JSX} from 'solid-js'
import type {ApprovalAsk} from '@conciv/types/chat-event-types'
import type {ToolCallPart} from '@conciv/types/chat-message-types'
import type {ToolViewCtx} from '@conciv/types/tool-view-types'
import {TracePermissionBlock} from '@conciv/ui-kit-chat/tools'
import {ScrollArea} from '@conciv/ui-kit-system'

const STRIP = 'flex flex-col max-h-40cqh bg-chat-bg border-bs border-chat-line-soft'
const VIEWPORT =
  'flex-1 min-h-0 scrollbar-hidden overflow-y-auto overscroll-contain scroll-py-2 py-2 pe-chat-inset ps-chat-inset'
const LIST = 'flex flex-col gap-1.5 min-w-0 p-0 list-none'

function askPart(ask: ApprovalAsk): ToolCallPart {
  const part: ToolCallPart = {
    type: 'tool-call',
    id: ask.toolCallId,
    name: ask.toolName,
    arguments: JSON.stringify(ask.input ?? {}),
    state: 'approval-requested',
    approval: {id: ask.approvalId, needsApproval: true},
  }
  return ask.permission === undefined ? part : {...part, metadata: {permission: ask.permission}}
}

export function PermissionStrip(props: {asks: readonly ApprovalAsk[]; ctx: ToolViewCtx}): JSX.Element {
  const [local] = splitProps(props, ['asks', 'ctx'])
  return (
    <Show when={local.asks.length > 0}>
      <ScrollArea.Root class={STRIP}>
        <ScrollArea.Viewport class={VIEWPORT}>
          <ScrollArea.Content>
            <ul class={LIST} aria-label="Permission requests" data-agent-hidden="">
              <For each={local.asks}>
                {(ask) => {
                  const part = askPart(ask)
                  return (
                    <TracePermissionBlock
                      part={part}
                      ctx={local.ctx}
                      target={ask.toolName}
                      explanation={local.ctx.catalog.meta(part.name)?.summary}
                    />
                  )
                }}
              </For>
            </ul>
          </ScrollArea.Content>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar>
          <ScrollArea.Thumb />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    </Show>
  )
}
