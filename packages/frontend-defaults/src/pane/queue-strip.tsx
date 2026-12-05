import {For, Show, type JSX} from 'solid-js'
import type {QueuedMessage} from '@conciv/ui-kit-chat'
import {QueueItem, QueueItemProvider} from '@conciv/ui-kit-chat'

type QueueStripProps = {queue: readonly QueuedMessage[]}

const VISIBLE_LIMIT = 3

const STRIP = 'bg-chat-queue-bg border-bs border-chat-line-soft'
const STRIP_COLUMN = 'chat-column mx-auto flex flex-col gap-0.75 py-2 pe-chat-inset ps-chat-inset'
const HEADER = 'flex items-center gap-2.25'
const CAP = 'block text-cap-box'
const HEADER_LABEL = `${CAP} font-chat-mono text-chat-micro leading-inherit uppercase tracking-chat-caps text-chat-microlabel`
const HEADER_META = `${CAP} font-chat-mono text-chat-xs leading-inherit text-chat-text-3`
const ROW = 'flex items-center gap-1.5 min-w-0'
const BRANCH = `${CAP} flex-none font-chat-mono text-chat-sm leading-inherit text-chat-glyph`
const MARK = `${CAP} flex-none text-chat-xs leading-inherit text-chat-faint`
const TEXT = `${CAP} flex-1 min-w-0 truncate text-chat-base leading-inherit font-chat text-chat-text-2`
const STATE_TYPE = 'font-chat-mono text-chat-micro leading-inherit uppercase tracking-widest text-chat-faint'
const STATE = `${CAP} ${STATE_TYPE}`
const ACTION =
  'flex-none pad-optical-1 rounded-chat-sm bg-transparent border-none cursor-pointer text-chat-2xs leading-inherit trans-color-bg hover:bg-chat-fill focus-visible:outline-focus focus-visible:outline-offset-2'
const REMOVE = `${ACTION} text-chat-text-3 hover:text-chat-danger`
const STEER = `${ACTION} text-chat-accent`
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
        <div class={STRIP_COLUMN}>
          <div class={HEADER}>
            <span class={HEADER_LABEL}>Queue</span>
            <span class={HEADER_META}>{props.queue.length} waiting · runs in order</span>
          </div>
          <ul class="flex flex-col p-0 list-none">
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
      </div>
    </Show>
  )
}
