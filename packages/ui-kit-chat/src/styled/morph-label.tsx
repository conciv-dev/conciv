import {createEffect, createSignal, For, on, splitProps, untrack, type JSX} from 'solid-js'
import {Presence, prefersReducedMotion} from '@conciv/ui-kit-system'

const BOX = 'relative grid overflow-hidden'
const CELL = 'row-start-1 col-start-1 block min-w-0 truncate tabular-nums'
const CELL_MOTION =
  'data-open:animate-chat-word-in data-open:animate-duration-200 data-open:animate-ease-out data-open:motion-reduce:animate-none data-closed:animate-chat-word-out data-closed:animate-duration-160 data-closed:animate-ease-out data-closed:motion-reduce:animate-none'

type Line = {id: number; text: string}

export function MorphLabel(props: {text: string; class?: string; boxClass?: string}): JSX.Element {
  const [local] = splitProps(props, ['text', 'class', 'boxClass'])
  const [lines, setLines] = createSignal<Line[]>([{id: 0, text: untrack(() => local.text)}])
  const current = () => lines().at(-1)
  createEffect(
    on(
      () => local.text,
      (next) => {
        const entries = lines()
        const latest = entries.at(-1)
        if (!latest || latest.text === next) return
        const entry = {id: latest.id + 1, text: next}
        setLines(entries.length === 1 && !prefersReducedMotion() ? [latest, entry] : [entry])
      },
      {defer: true},
    ),
  )
  const drop = (id: number) => setLines((entries) => entries.filter((entry) => entry.id !== id))
  return (
    <span class={`${BOX}  ${local.boxClass ?? ''}`}>
      <For each={lines()}>
        {(entry) => (
          <Presence
            present={entry.id === current()?.id}
            lazyMount
            unmountOnExit
            motion={CELL_MOTION}
            class={`${CELL}  ${local.class ?? ''}`}
            onExitComplete={() => drop(entry.id)}
          >
            {entry.text}
          </Presence>
        )}
      </For>
    </span>
  )
}
