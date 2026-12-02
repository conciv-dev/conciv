import {createEffect, Match, on, Switch, type JSX} from 'solid-js'
import {HoverCard as Ark} from '@ark-ui/solid/hover-card'
import type {AnchoredListboxRect} from './anchored-listbox.js'
import {nativeFocusPart} from './native-focus.js'

const CONTENT =
  'hidden data-[state=open]:block data-[state=open]:anim-combo z-[2147483647] w-60 rounded-chat-surface-md overflow-hidden bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg text-[0.75rem] font-chat focus-visible:outline-none'

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

type HoverCardCommonProps = {
  children: JSX.Element
  openDelay?: number
  closeDelay?: number
  sideOffset?: number
  class?: string
  label?: string
}

type TriggeredHoverCardProps = HoverCardCommonProps & {
  trigger: JSX.Element
  triggerClass?: string
}

type AnchoredHoverCardProps = HoverCardCommonProps & {
  anchor: AnchoredListboxRect | undefined
  onClose: () => void
}

function Card(props: Pick<HoverCardCommonProps, 'children' | 'class' | 'label'>): JSX.Element {
  return (
    <Ark.Positioner>
      <Ark.Content
        role={props.label === undefined ? undefined : 'group'}
        aria-label={props.label}
        class={`${CONTENT}  ${props.class ?? ''}`}
      >
        {props.children}
      </Ark.Content>
    </Ark.Positioner>
  )
}

function AnchoredHoverCard(props: AnchoredHoverCardProps): JSX.Element {
  return (
    <Ark.Root
      open={props.anchor !== undefined}
      onOpenChange={(details) => {
        if (!details.open) props.onClose()
      }}
      openDelay={props.openDelay ?? 0}
      closeDelay={props.closeDelay ?? 120}
      positioning={{
        strategy: 'fixed',
        placement: 'bottom-start',
        gutter: props.sideOffset ?? 6,
        getAnchorRect: () => props.anchor ?? null,
      }}
    >
      <Ark.Context>
        {(hoverCard) => {
          createEffect(
            on(
              () => props.anchor,
              (anchor) => {
                if (anchor !== undefined) hoverCard().reposition()
              },
            ),
          )
          return <Card {...props} />
        }}
      </Ark.Context>
    </Ark.Root>
  )
}

type HoverCardProps = TriggeredHoverCardProps | AnchoredHoverCardProps

function readAnchored(props: HoverCardProps): AnchoredHoverCardProps | undefined {
  return 'anchor' in props ? props : undefined
}

function readTriggered(props: HoverCardProps): TriggeredHoverCardProps | undefined {
  return 'anchor' in props ? undefined : props
}

function TriggeredHoverCard(props: TriggeredHoverCardProps): JSX.Element {
  return (
    <Ark.Root
      openDelay={props.openDelay ?? 0}
      closeDelay={props.closeDelay ?? 120}
      positioning={{strategy: 'fixed', placement: 'bottom-start', gutter: props.sideOffset ?? 6}}
    >
      <Trigger class={props.triggerClass} aria-label={props.label}>
        {props.trigger}
      </Trigger>
      <Card {...props} />
    </Ark.Root>
  )
}

export function HoverCard(props: HoverCardProps): JSX.Element {
  return (
    <Switch>
      <Match when={readAnchored(props)}>{(anchored) => <AnchoredHoverCard {...anchored()} />}</Match>
      <Match when={readTriggered(props)}>{(triggered) => <TriggeredHoverCard {...triggered()} />}</Match>
    </Switch>
  )
}
