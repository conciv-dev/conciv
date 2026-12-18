import {createMemo, Show, type JSX} from 'solid-js'
import {createEventSignal} from '@solid-primitives/event-listener'
import type {Box} from './runtime.js'
import type {Size} from './rpc.js'

const SURROUND = 'fixed inset-0 pointer-events-none'

const FRAME = 'absolute [box-shadow:0_0_0_1px_var(--chat-border-strong),0_0_0_100vmax_var(--chat-canvas)]'

const LABEL = 'absolute bottom-full start-0 pb-1 text-xs font-mono tabular-nums color-muted whitespace-nowrap'

type ViewportCanvasProps = {
  readonly size: () => Size | null
  readonly box: () => Box | null
}

export function ViewportCanvas(props: ViewportCanvasProps): JSX.Element {
  const moved = createEventSignal<{resize: Event; scroll: Event}>(window, ['resize', 'scroll'], {capture: true})
  const box = createMemo<Box | null>(() => {
    moved()
    return props.box()
  })
  const asked = createMemo<string>(() => {
    moved()
    const size = props.size()
    return size === null ? '' : `${size.width} × ${size.height}`
  })
  return (
    <Show when={box()}>
      {(live) => (
        <div class={SURROUND} aria-hidden="true">
          <div
            class={FRAME}
            style={{
              left: `${live().x}px`,
              top: `${live().y}px`,
              width: `${live().width}px`,
              height: `${live().height}px`,
            }}
          >
            <span class={LABEL}>{asked()}</span>
          </div>
        </div>
      )}
    </Show>
  )
}
