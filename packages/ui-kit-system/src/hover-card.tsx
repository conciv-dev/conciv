import {createMemo, mergeProps, splitProps, type JSX} from 'solid-js'
import {HoverCard as Ark, type UseHoverCardProps} from '@ark-ui/solid/hover-card'
import * as hoverCard from '@zag-js/hover-card'
import type {EventObject} from '@zag-js/core'
import {useMachine} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'

const CONTENT =
  'hidden data-[state=open]:block data-[state=open]:anim-combo z-[2147483647] rounded-chat-surface-md overflow-hidden bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg text-[0.75rem] font-chat focus-visible:outline-none'

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

const {closed} = hoverCard.machine.states

const agentHoverCard = {
  ...hoverCard,
  machine: {
    ...hoverCard.machine,
    states: {
      ...hoverCard.machine.states,
      closed: {
        ...closed,
        on: {
          ...closed.on,
          OPEN: [
            {guard: 'openedByAgent', actions: ['setTriggerValue', 'invokeOnOpen']},
            ...[closed.on?.OPEN ?? []].flat(),
          ],
        },
      },
    },
    implementations: {
      ...hoverCard.machine.implementations,
      guards: {
        ...hoverCard.machine.implementations?.guards,
        openedByAgent: ({event}: {event: EventObject}) => event.agentCall?.reason === 'imperative',
      },
    },
  },
}

const DEFAULTS = {openDelay: 0, closeDelay: 120}
const POSITIONING = {strategy: 'fixed', placement: 'bottom-start', gutter: 6} as const

function withDefaults<Props extends {positioning?: hoverCard.PositioningOptions | undefined}>(props: Props) {
  return mergeProps(DEFAULTS, props, {
    get positioning(): hoverCard.PositioningOptions {
      return {...POSITIONING, ...props.positioning}
    },
  })
}

type HoverCardProps = UseHoverCardProps & {
  readonly dir?: never
  readonly getRootNode?: never
  trigger: JSX.Element
  triggerClass?: string
  children: JSX.Element
  class?: string
  label?: string
}

export function HoverCard(props: HoverCardProps): JSX.Element {
  const [machine] = splitProps(props, hoverCard.props)
  const service = useMachine({
    machine: agentHoverCard,
    props: withDefaults(machine),
    agent: {actions: ['setOpen']},
  })
  const api = createMemo(() => hoverCard.connect(service, service.normalize))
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
