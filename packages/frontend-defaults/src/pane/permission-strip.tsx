import {createMemo, For, splitProps, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {differenceBy} from 'es-toolkit'
import type {ApprovalAsk} from '@conciv/types/permission-rows'
import type {ToolCallPart} from '@conciv/types/chat-message-types'
import type {ToolViewCtx} from '@conciv/types/tool-view-types'
import {TracePermissionBlock} from '@conciv/ui-kit-chat/tools'
import {Presence, ScrollArea} from '@conciv/ui-kit-system'
import {CHAT_INSET_END} from './inset-classes.js'

const HEIGHT_MOTION =
  'grid grid-rows-1 motion-safe:data-open:anim-collapse-open motion-safe:data-closed:anim-collapse-closed'
const ANCHOR = 'relative h-0 z-permission-strip'
const STRIP_MOTION =
  'absolute bottom-0 inset-x-0 flex flex-col origin-bottom motion-safe:data-open:anim-presence-in motion-safe:data-closed:anim-presence-out'
const ITEM = 'list-none min-w-0'
const ITEM_MOTION = `group min-w-0 ${HEIGHT_MOTION}`
const CARD_MOTION = 'group-data-open:anim-presence-in group-data-closed:anim-presence-out'
const STRIP = 'flex flex-col min-h-0 max-h-30cqh overflow-hidden bg-secondary border-bs border-base shadow-chat'
const VIEWPORT = `flex-1 min-h-0 scrollbar-hidden overflow-y-auto overscroll-contain scroll-py-2 py-1.25 ${CHAT_INSET_END} ps-chat-inset`
const LIST = 'flex flex-col min-w-0 p-0 list-none'
const ITEM_BODY = `min-h-0 min-w-0 overflow-y-clip py-0.75 list-none ${CARD_MOTION}`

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

function shownAsks(
  previous: readonly ApprovalAsk[],
  waiting: readonly ApprovalAsk[],
  waitingIds: ReadonlySet<string>,
  exited: Readonly<Record<string, boolean>>,
): readonly ApprovalAsk[] {
  const staying = previous.filter((ask) => waitingIds.has(ask.approvalId) || exited[ask.approvalId] !== true)
  return [...staying, ...differenceBy(waiting, staying, (ask) => ask.approvalId)]
}

function StripCard(props: {ask: ApprovalAsk; waiting: boolean; ctx: ToolViewCtx; onExited: () => void}): JSX.Element {
  const [local] = splitProps(props, ['ask', 'waiting', 'ctx', 'onExited'])
  const part = createMemo(() => askPart(local.ask))
  return (
    <li class={ITEM}>
      <Presence
        present={local.waiting}
        lazyMount
        unmountOnExit
        motion={ITEM_MOTION}
        inert={!local.waiting}
        aria-hidden={local.waiting ? undefined : 'true'}
        onExitComplete={() => local.onExited()}
      >
        <ul role="none" class={ITEM_BODY}>
          <TracePermissionBlock
            part={part()}
            ctx={local.ctx}
            target={local.ask.toolName}
            explanation={local.ctx.catalog.meta(part().name)?.summary}
          />
        </ul>
      </Presence>
    </li>
  )
}

export function PermissionStrip(props: {asks: readonly ApprovalAsk[]; ctx: ToolViewCtx}): JSX.Element {
  const [local] = splitProps(props, ['asks', 'ctx'])
  const [exited, setExited] = createStore<Record<string, boolean>>({})
  const waitingIds = createMemo(() => new Set(local.asks.map((ask) => ask.approvalId)))
  const shown = createMemo<readonly ApprovalAsk[]>(
    (previous) => shownAsks(previous, local.asks, waitingIds(), exited),
    [],
  )
  return (
    <div class={ANCHOR}>
      <Presence present={shown().length > 0} lazyMount unmountOnExit motion={STRIP_MOTION}>
        <ScrollArea.Root class={STRIP}>
          <ScrollArea.Viewport class={VIEWPORT}>
            <ScrollArea.Content>
              <ul class={LIST} aria-label="Permission requests" data-agent-hidden="">
                <For each={shown()}>
                  {(ask) => (
                    <StripCard
                      ask={ask}
                      waiting={waitingIds().has(ask.approvalId)}
                      ctx={local.ctx}
                      onExited={() => setExited(ask.approvalId, true)}
                    />
                  )}
                </For>
              </ul>
            </ScrollArea.Content>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar>
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      </Presence>
    </div>
  )
}
