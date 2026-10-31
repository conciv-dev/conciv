import type {JSX} from 'solid-js'
import {HoverCard as Ark} from '@ark-ui/solid/hover-card'
import {POPUP_ENTER} from './list-panel.js'

const CONTENT = `hidden data-[state=open]:block ${POPUP_ENTER} z-[2147483647] w-60 rounded-chat-surface-md overflow-hidden bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg text-[0.75rem] focus-visible:outline-none`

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
  return (
    <Ark.Root
      openDelay={props.openDelay ?? 0}
      closeDelay={props.closeDelay ?? 120}
      positioning={{strategy: 'fixed', placement: 'bottom-start', gutter: props.sideOffset ?? 6}}
    >
      <Ark.Trigger class={props.triggerClass} aria-label={props.label}>
        {props.trigger}
      </Ark.Trigger>
      <Ark.Positioner>
        <Ark.Content class={`${CONTENT}  ${props.class ?? ''}`}>{props.children}</Ark.Content>
      </Ark.Positioner>
    </Ark.Root>
  )
}
