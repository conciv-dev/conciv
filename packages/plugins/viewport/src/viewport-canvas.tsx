import {createMemo, Show, type JSX} from 'solid-js'
import {createEventSignal} from '@solid-primitives/event-listener'
import type {Box} from './runtime.js'

const SURROUND = 'fixed inset-0 pointer-events-none z-under'

const FRAME = 'absolute left-$left top-$top w-$width h-$height'

const EDGE = 'absolute inset-0 [box-shadow:0_0_0_1px_var(--chat-border-strong),0_0_0_100vmax_var(--chat-canvas)]'

const SLOT = 'absolute start-0 top-0 pb-1 [transform:translateY(max(-100%,calc(-1*var(--top))))]'

const TOOLBAR = 'pointer-events-auto flex p-1 rounded-md bg-base border border-base shadow-sm'

type ViewportCanvasProps = {
  readonly box: () => Box | null
  readonly children: JSX.Element
}

export function ViewportCanvas(props: ViewportCanvasProps): JSX.Element {
  const moved = createEventSignal<{resize: Event; scroll: Event}>(window, ['resize', 'scroll'], {capture: true})
  const box = createMemo<Box | null>(() => {
    moved()
    return props.box()
  })
  return (
    <Show when={box()}>
      {(live) => (
        <div class={SURROUND}>
          <div
            class={FRAME}
            style={{
              '--left': `${live().x}px`,
              '--top': `${live().y}px`,
              '--width': `${live().width}px`,
              '--height': `${live().height}px`,
            }}
          >
            <div class={EDGE} aria-hidden="true" />
            <div class={SLOT}>
              <div class={TOOLBAR}>{props.children}</div>
            </div>
          </div>
        </div>
      )}
    </Show>
  )
}
