import {Show, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import SquarePen from 'lucide-solid/icons/square-pen'
import FoldVertical from 'lucide-solid/icons/fold-vertical'
import Square from 'lucide-solid/icons/square'
import Info from 'lucide-solid/icons/info'
import {Button, Progress} from '@conciv/ui-kit-system'
import {ERROR_ROW, SKELETON_PULSE} from '../lib/classes.js'

const DIVIDER =
  'self-stretch flex items-center gap-2.5 px-0.5 anim-rise-quick before:content-empty before:flex-1 before:h-0 before:border-t before:border-solid before:border-base after:content-empty after:flex-1 after:h-0 after:border-t after:border-solid after:border-base'
const DIVIDER_LABEL = 'inline-flex items-center gap-1.25 text-xs leading-inherit font-medium tracking-wider uppercase'
const DEFERRED = 'anim-rise-quick animate-delay-200 animate-fill-mode-backwards'
const SKELETON_BUBBLE = `rounded-lg bg-active ${SKELETON_PULSE} h-9`
const EARLIER_OVERLAY = 'absolute inset-inline-0 top-0 z-earlier-messages flex flex-col gap-2 py-2.5'
const SPIN = 'origin-center animate-spin animate-duration-850 motion-reduce:animate-none'
const EARLIER_FAILED = `${ERROR_ROW} leading-inherit`

type DividerKind = 'new' | 'compact' | 'stopped'

const DIVIDER_ICON = {new: SquarePen, compact: FoldVertical, stopped: Square} satisfies Record<DividerKind, unknown>

const DIVIDER_TEXT: Record<DividerKind, string> = {new: 'New session', compact: 'Context compacted', stopped: 'Stopped'}

export function Divider(props: {kind: DividerKind; pending?: boolean}): JSX.Element {
  const icon = () => DIVIDER_ICON[props.kind]
  const label = () => (props.pending ? 'Compacting…' : DIVIDER_TEXT[props.kind])
  return (
    <div
      class={DIVIDER}
      classList={{'color-primary': props.pending, 'color-faint': !props.pending}}
      role="separator"
      aria-label={label()}
    >
      <span class={DIVIDER_LABEL}>
        <Dynamic component={icon()} class={`size-3 ${props.pending ? SPIN : ''}`} aria-hidden="true" />
        {label()}
      </span>
    </div>
  )
}

export function Notice(props: {label: string}): JSX.Element {
  return (
    <div class={`${DIVIDER} color-faint`} role="note" aria-label={props.label}>
      <span class={DIVIDER_LABEL}>
        <Info class="size-3" aria-hidden="true" />
        {props.label}
      </span>
    </div>
  )
}

const RING_SIZE = {
  small: '[--size:0.75rem] [--thickness:0.125rem]',
  large: '[--size:1.375rem] [--thickness:0.15625rem]',
}

export function SpinningRing(props: {size: keyof typeof RING_SIZE}): JSX.Element {
  return (
    <Progress.Root value={25} class={`block ${RING_SIZE[props.size]}`} aria-hidden="true">
      <Progress.Circle class={SPIN}>
        <Progress.CircleTrack class="stroke-current color-faint" />
        <Progress.CircleRange class="stroke-cap-round stroke-primary" />
      </Progress.Circle>
    </Progress.Root>
  )
}

export function CompactSpinner(): JSX.Element {
  return (
    <div
      class="inline-flex shrink-0 size-8.5 items-center justify-center"
      role="status"
      aria-label="Compacting context…"
    >
      <SpinningRing size="large" />
    </div>
  )
}

export function ConversationSkeleton(props: {label?: string}): JSX.Element {
  return (
    <div class={`flex flex-col gap-2.5 ${DEFERRED}`} role="status" aria-label={props.label ?? 'Loading conversation'}>
      <div class={`${SKELETON_BUBBLE} w-3/5 self-start`} />
      <div class={`${SKELETON_BUBBLE} w-2/5 self-end`} />
      <div class={`${SKELETON_BUBBLE} w-1/2 self-start`} />
    </div>
  )
}

export type EarlierStatus = 'idle' | 'loading' | 'failed'

export function EarlierMessages(props: {status: EarlierStatus; onRetry: () => void; class: string}): JSX.Element {
  return (
    <>
      <Show when={props.status === 'loading'}>
        <div class={`${EARLIER_OVERLAY} ${DEFERRED} ${props.class}`}>
          <ConversationSkeleton label="Loading earlier messages" />
        </div>
      </Show>
      <Show when={props.status === 'failed'}>
        <div class={`${EARLIER_OVERLAY} ${props.class}`}>
          <div class={EARLIER_FAILED} role="alert">
            <span class="flex-1 text-cap-box">Couldn’t load earlier messages.</span>
            <Button variant="outline-danger" onClick={() => props.onRetry()}>
              Retry
            </Button>
          </div>
        </div>
      </Show>
    </>
  )
}
