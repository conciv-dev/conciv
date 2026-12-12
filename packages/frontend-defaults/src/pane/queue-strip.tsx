import {For, Show, type JSX} from 'solid-js'
import type {QueuedMessage} from '@conciv/ui-kit-chat'
import {QueueItem, QueueItemProvider} from '@conciv/ui-kit-chat'
import {MICRO_LABEL} from '../lib/classes.js'

type QueueStripProps = {queue: readonly QueuedMessage[]}

const VISIBLE_LIMIT = 3

const STRIP = 'flex flex-col gap-0.75 py-2 px-inset bg-sunken border-bs border-base'
const HEADER = 'flex items-center gap-2.25'
const LABEL = `cap-text ${MICRO_LABEL}`
const HEADER_META = 'cap-text font-mono text-xs leading-inherit color-faint'
const ROW = 'flex items-center gap-1.5 min-w-0'
const BRANCH = `${HEADER_META} flex-none`
const MARK = 'cap-text flex-none text-xs leading-inherit color-faint'
const TEXT = 'cap-text flex-1 min-w-0 truncate text-sm leading-inherit font-sans color-muted'
const ACTION =
  'flex-none pad-optical-1 rounded-sm bg-transparent border-none cursor-pointer text-xs leading-inherit trans-colors hover:bg-hover focus-ring'
const REMOVE = `${ACTION} color-faint hover:color-error`
const STEER = `${ACTION} color-primary`
const MORE_ROW = `${ROW} ${MICRO_LABEL}`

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
          <span class={LABEL}>Queue</span>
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
                    <span class="cap-text">Steer</span>
                  </QueueItem.Steer>
                  <QueueItem.Remove class={REMOVE}>
                    <span class="cap-text">Remove</span>
                  </QueueItem.Remove>
                  <span class={LABEL}>queued</span>
                </li>
              </QueueItemProvider>
            )}
          </For>
          <Show when={overflow() > 0}>
            <li class={MORE_ROW}>
              <span class={BRANCH} aria-hidden="true">
                └─
              </span>
              <span class="cap-text">+{overflow()} more</span>
            </li>
          </Show>
        </ul>
      </div>
    </Show>
  )
}
