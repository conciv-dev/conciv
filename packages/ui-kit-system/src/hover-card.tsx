import {createMemo, type JSX} from 'solid-js'
import {HoverCard as Ark} from '@ark-ui/solid/hover-card'
import * as hoverCard from '@zag-js/hover-card'
import {normalizeProps} from '@zag-js/solid'
import {useMachine} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'

const CONTENT =
  'hidden data-[state=open]:block data-[state=open]:anim-combo z-[2147483647] w-60 rounded-chat-surface-md overflow-hidden bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg text-[0.75rem] font-chat focus-visible:outline-none'

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

export function HoverCard(props: {
  trigger: JSX.Element
  triggerClass?: string
  children: JSX.Element
  openDelay?: number
  closeDelay?: number
  sideOffset?: number
  class?: string
  label?: string
}): JSX.Element {
  const service = useMachine({
    machine: hoverCard,
    props: {
      get openDelay() {
        return props.openDelay ?? 0
      },
      get closeDelay() {
        return props.closeDelay ?? 120
      },
      get positioning(): hoverCard.PositioningOptions {
        return {strategy: 'fixed', placement: 'bottom-start', gutter: props.sideOffset ?? 6}
      },
    },
    agent: {actions: ['setOpen']},
  })
  const api = createMemo(() => hoverCard.connect(service, normalizeProps))
  return (
    <Ark.RootProvider value={api}>
      <Trigger class={props.triggerClass} aria-label={props.label}>
        {props.trigger}
      </Trigger>
      <Ark.Positioner>
        <Ark.Content
          role={props.label === undefined ? undefined : 'group'}
          aria-label={props.label}
          class={`${CONTENT}  ${props.class ?? ''}`}
        >
          {props.children}
        </Ark.Content>
      </Ark.Positioner>
    </Ark.RootProvider>
  )
}
