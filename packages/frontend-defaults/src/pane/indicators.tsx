import {type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import SquarePen from 'lucide-solid/icons/square-pen'
import FoldVertical from 'lucide-solid/icons/fold-vertical'
import Square from 'lucide-solid/icons/square'
import Info from 'lucide-solid/icons/info'
import {Progress} from '@conciv/ui-kit-system'
import {SKELETON_PULSE} from '../shell/skeleton-classes.js'

const DIVIDER =
  'self-stretch flex items-center gap-2.5 px-0.5 anim-msg before:content-empty before:flex-1 before:h-0 before:border-t before:border-solid before:border-base after:content-empty after:flex-1 after:h-0 after:border-t after:border-solid after:border-base'
const DIVIDER_LABEL = 'inline-flex items-center gap-1.25 text-xs leading-inherit font-medium tracking-wider uppercase'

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
        <Dynamic
          component={icon()}
          class={`size-3 ${props.pending ? 'origin-center anim-compact' : ''}`}
          aria-hidden="true"
        />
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

export function CompactSpinner(): JSX.Element {
  return (
    <div
      class="inline-flex shrink-0 size-8.5 items-center justify-center"
      role="status"
      aria-label="Compacting context…"
    >
      <Progress.Root value={25} class="block [--size:1.375rem] [--thickness:0.15625rem]" aria-hidden="true">
        <Progress.Circle class="origin-center anim-compact">
          <Progress.CircleTrack class="stroke-current color-faint" />
          <Progress.CircleRange class="stroke-cap-round stroke-primary" />
        </Progress.Circle>
      </Progress.Root>
    </div>
  )
}

const SKELETON_BUBBLE = `rounded-lg bg-active ${SKELETON_PULSE} h-9`

export function ConversationSkeleton(props: {label?: string}): JSX.Element {
  return (
    <div
      class="flex flex-col gap-2.5 anim-msg animate-delay-200 animate-fill-mode-backwards"
      role="status"
      aria-label={props.label ?? 'Loading conversation'}
    >
      <div class={`${SKELETON_BUBBLE} w-3/5 self-start`} />
      <div class={`${SKELETON_BUBBLE} w-2/5 self-end`} />
      <div class={`${SKELETON_BUBBLE} w-1/2 self-start`} />
    </div>
  )
}
