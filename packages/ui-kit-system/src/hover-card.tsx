import type {JSX} from 'solid-js'
import {HoverCard as Ark} from '@ark-ui/solid/hover-card'
import * as hoverCard from '@zag-js/hover-card'
import {defineAgent, useAgent} from './agent/define-agent.js'
import {nativeFocusPart} from './native-focus.js'

const CONTENT =
  'hidden data-[state=open]:block data-[state=open]:anim-combo z-[2147483647] w-60 rounded-chat-surface-md overflow-hidden bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg text-[0.75rem] font-chat focus-visible:outline-none'

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

const agent = defineAgent({
  name: 'hover-card',
  machine: hoverCard.machine,
  connect: hoverCard.connect,
  anatomy: hoverCard.anatomy,
  actions: ['setOpen'],
  defaults: {open: false},
  props: hoverCard.props,
})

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
  const hoverCardAgent = useAgent({
    agent,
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
  })
  return (
    <Ark.RootProvider value={hoverCardAgent.api}>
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
