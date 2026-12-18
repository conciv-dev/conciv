import {createMemo, Show, type JSX} from 'solid-js'
import {createEventSignal} from '@solid-primitives/event-listener'
import {createKeyed} from '@conciv/frontend-plugin-api'
import type {Box} from './runtime.js'

const SURROUND = 'fixed inset-0 pointer-events-none z-under [--flip:200ms] motion-reduce:[--flip:0.01ms]'

const GLIDE = '[transition:transform_var(--flip)_var(--ease-expo)]'

const FRAME = `absolute left-$left top-$top w-$width h-$height origin-top-left ${GLIDE} [transform:translate(var(--dx,0px),var(--dy,0px))_scale(var(--sx,1),var(--sy,1))]`

const EDGE = 'absolute inset-0 [box-shadow:0_0_0_1px_var(--chat-border-strong),0_0_0_100vmax_var(--chat-canvas)]'

const ANCHOR = `absolute left-$left top-$top w-$width origin-top-left ${GLIDE} [transform:translate(var(--dx,0px),var(--dy,0px))]`

const SLOT = 'flex justify-center pb-1 [transform:translateY(max(-100%,calc(-1*var(--top))))]'

const TOOLBAR = 'pointer-events-auto w-max shrink-0 p-1 rounded-md bg-base border border-base shadow-sm'

const IDENTITY = {'--dx': '0px', '--dy': '0px', '--sx': '1', '--sy': '1'}

type ViewportCanvasProps = {
  readonly box: () => Box | null
  readonly children: JSX.Element
}

function sameBox(one: Box, other: Box): boolean {
  return one.x === other.x && one.y === other.y && one.width === other.width && one.height === other.height
}

function inverse(before: Box, live: Box): Record<string, string> {
  return {
    '--dx': `${before.x - live.x}px`,
    '--dy': `${before.y - live.y}px`,
    '--sx': `${live.width === 0 ? 1 : before.width / live.width}`,
    '--sy': `${live.height === 0 ? 1 : before.height / live.height}`,
  }
}

export function ViewportCanvas(props: ViewportCanvasProps): JSX.Element {
  const moved = createEventSignal<{resize: Event; scroll: Event}>(window, ['resize', 'scroll'], {capture: true})
  const flip: {surround?: HTMLElement; before?: Box} = {}
  const box = createMemo<Box | null>(() => {
    moved()
    return props.box()
  })
  const write = (values: Record<string, string>) => {
    for (const [name, value] of Object.entries(values)) flip.surround?.style.setProperty(name, value)
  }
  createKeyed(
    box,
    (live) => {
      const before = flip.before
      flip.before = live
      if (before === undefined || flip.surround === undefined) return
      flip.surround.style.setProperty('--flip', '0s')
      write(inverse(before, live))
      const played = requestAnimationFrame(() => {
        flip.surround?.style.removeProperty('--flip')
        write(IDENTITY)
      })
      return () => cancelAnimationFrame(played)
    },
    {equals: sameBox},
  )
  return (
    <Show when={box()}>
      {(live) => (
        <div
          class={SURROUND}
          ref={(element) => {
            flip.surround = element
          }}
          style={{
            '--left': `${live().x}px`,
            '--top': `${live().y}px`,
            '--width': `${live().width}px`,
            '--height': `${live().height}px`,
          }}
        >
          <div class={FRAME}>
            <div class={EDGE} aria-hidden="true" />
          </div>
          <div class={ANCHOR}>
            <div class={SLOT}>
              <div class={TOOLBAR}>{props.children}</div>
            </div>
          </div>
        </div>
      )}
    </Show>
  )
}
