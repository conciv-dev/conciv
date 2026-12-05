import {For, Show, type JSX} from 'solid-js'
import type {QueuedMessage} from '@conciv/ui-kit-chat'
import {QueueItem, QueueItemProvider} from '@conciv/ui-kit-chat'

type QueueStripProps = {queue: readonly QueuedMessage[]}

const VISIBLE_LIMIT = 3

const STRIP =
  'flex flex-col gap-[3px] py-2 pe-chat-inset ps-chat-inset [background:var(--chat-queue-bg)] [border-block-start:1px_solid_var(--chat-line-soft)]'
const HEADER = 'flex items-center gap-[9px]'
const CAP = 'block text-cap-box'
const HEADER_LABEL = `${CAP} [font-family:var(--chat-mono)] text-[9.5px] uppercase tracking-[0.13em] [color:var(--chat-microlabel)]`
const HEADER_META = `${CAP} [font-family:var(--chat-mono)] text-[11px] [color:var(--chat-text-3)]`
const ROW = 'flex items-center gap-1.5 min-w-0'
const BRANCH = `${CAP} flex-none [font-family:var(--chat-mono)] text-[12px] [color:var(--chat-glyph)]`
const MARK = `${CAP} flex-none text-[11px] [color:var(--chat-faint)]`
const TEXT = `${CAP} flex-1 min-w-0 truncate text-[12.5px] [font-family:var(--chat-font)] [color:var(--chat-text-2)]`
const STATE_TYPE = '[font-family:var(--chat-mono)] text-[9.5px] uppercase tracking-[0.1em] [color:var(--chat-faint)]'
const STATE = `${CAP} ${STATE_TYPE}`
const ACTION =
  'flex-none pad-optical-1 rounded-chat-sm bg-transparent [border:none] cursor-pointer text-[10.5px] [transition:color_120ms_var(--chat-ease),background-color_120ms_var(--chat-ease)] hover:[background:var(--chat-fill)] focus-visible:[outline:var(--chat-focus)] focus-visible:[outline-offset:0.125rem]'
const REMOVE = `${ACTION} [color:var(--chat-text-3)] hover:[color:var(--chat-danger)]`
const STEER = `${ACTION} [color:var(--chat-accent)]`
const MORE_ROW = `${ROW} ${STATE_TYPE}`

function branchGlyph(last: boolean): string {
  return last ? '└─' : '├─'
}

export function QueueStrip(props: QueueStripProps): JSX.Element {
  const visible = () => props.queue.slice(0, VISIBLE_LIMIT)
  const overflow = () => Math.max(0, props.queue.length - VISIBLE_LIMIT)
  const lastVisibleIndex = () => visible().length - 1
  return (
    <Show when={props.queue.length > 0}>
      <div class={STRIP}>
        <div class={HEADER}>
          <span class={HEADER_LABEL}>Queue</span>
          <span class={HEADER_META}>{props.queue.length} waiting · runs in order</span>
        </div>
        <ul class="flex flex-col m-0 p-0 list-none">
          <For each={visible()}>
            {(item, index) => (
              <QueueItemProvider value={item}>
                <li class={ROW}>
                  <span class={BRANCH} aria-hidden="true">
                    {branchGlyph(index() === lastVisibleIndex() && overflow() === 0)}
                  </span>
                  <span class={MARK} aria-hidden="true">
                    ◦
                  </span>
                  <QueueItem.Text class={TEXT} />
                  <QueueItem.Steer class={STEER}>
                    <span class={CAP}>Steer</span>
                  </QueueItem.Steer>
                  <QueueItem.Remove class={REMOVE}>
                    <span class={CAP}>Remove</span>
                  </QueueItem.Remove>
                  <span class={STATE}>queued</span>
                </li>
              </QueueItemProvider>
            )}
          </For>
          <Show when={overflow() > 0}>
            <li class={MORE_ROW}>
              <span class={BRANCH} aria-hidden="true">
                └─
              </span>
              <span class={CAP}>+{overflow()} more</span>
            </li>
          </Show>
        </ul>
      </div>
    </Show>
  )
}
