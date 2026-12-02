import {createMemo, createSignal, Show, splitProps, type JSX} from 'solid-js'
import {normalizeProps} from '@zag-js/solid'
import {createTimer} from '@solid-primitives/timer'
import {prefersReducedMotion} from '@conciv/ui-kit-system'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {MorphLabel} from './morph-label.js'
import {FOCUS} from './classes.js'

const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
const FROZEN_FRAME = '⠿'
const FRAME_MS = 90

const STOP_LABEL = 'Stop generating'

const ROOT = 'flex items-baseline gap-2 min-w-0 w-full ps-[var(--chat-trace-gutter)] anim-msg'
const GLYPH = 'flex-none inline-block w-[1ch] text-[12px] leading-[1.5] [font-family:var(--chat-mono)] text-chat-accent'
const LABEL = 'text-[12px] leading-[1.5] [font-family:var(--chat-mono)] text-chat-text-2'
const STOP = `flex-none self-stretch inline-flex items-center px-1.5 rounded-chat-sm cursor-pointer [background:transparent] [border:none] [font-family:var(--chat-mono)] text-[9.5px] font-bold uppercase tracking-[0.12em] leading-none text-chat-text-3 hover:text-chat-danger trans-color-bg ${FOCUS}`

function StopButton(props: {onStop: () => void}): JSX.Element {
  const service = useMachine({machine: button, props: {type: 'button', action: () => props.onStop()}})
  const api = createMemo(() => button.connect(service, normalizeProps))
  return (
    <button {...api().getRootProps()} class={STOP} aria-label={STOP_LABEL}>
      Stop
    </button>
  )
}

export function NowLine(props: {title: string; onStop?: () => void}): JSX.Element {
  const [local] = splitProps(props, ['title', 'onStop'])
  const [frameIndex, setFrameIndex] = createSignal(0)
  createTimer(
    () => setFrameIndex((index) => (index + 1) % FRAMES.length),
    () => (prefersReducedMotion() ? false : FRAME_MS),
    setInterval,
  )
  const glyph = createMemo(() => (prefersReducedMotion() ? FROZEN_FRAME : (FRAMES[frameIndex()] ?? FROZEN_FRAME)))
  return (
    <div class={ROOT} role="status" aria-label="Agent activity">
      <span class={GLYPH} aria-hidden="true">
        {glyph()}
      </span>
      <MorphLabel text={local.title} boxClass="flex-1 min-w-0" class={LABEL} />
      <Show when={local.onStop}>
        <StopButton onStop={() => local.onStop?.()} />
      </Show>
    </div>
  )
}
