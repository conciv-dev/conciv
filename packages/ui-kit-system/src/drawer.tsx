import {createMemo, Show, splitProps, type ComponentProps, type JSX} from 'solid-js'
import {Drawer as Ark, type DrawerOpenChangeDetails, type DrawerSnapPointChangeDetails} from '@ark-ui/solid/drawer'
import * as drawer from '@zag-js/drawer'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import X from 'lucide-solid/icons/x'
import {Button} from './button.js'
import {LayerPortal} from './layer-portal.js'

const TOP_LAYER = 'z-[2147483647]'
const PLACE = {page: 'fixed', contained: 'absolute'}
const BACKDROP =
  'inset-0 z-[2147483646] [&[hidden]]:hidden [background:var(--chat-backdrop)] data-[state=open]:anim-drawer-backdrop-in data-[state=closed]:anim-drawer-backdrop-out'
const POSITIONER = `inset-0 ${TOP_LAYER} flex [&[hidden]]:hidden pointer-events-none items-end justify-center data-[swipe-direction=up]:items-start data-[swipe-direction=left]:items-stretch data-[swipe-direction=left]:justify-start data-[swipe-direction=right]:items-stretch data-[swipe-direction=right]:justify-end`
const CONTENT =
  'relative flex [&[hidden]]:hidden pointer-events-auto flex-col min-h-0 min-w-0 bg-chat-panel text-chat-text font-chat font-normal text-[0.875rem] leading-[1.45] border-chat-line shadow-chat-lg focus-visible:outline-none trans-drawer after:content-[""] after:absolute after:bg-inherit after:pointer-events-none'
const BOTTOM =
  'data-[swipe-direction=down]:w-full data-[swipe-direction=down]:h-full data-[swipe-direction=down]:max-h-[96%] data-[swipe-direction=down]:border-t data-[swipe-direction=down]:rounded-t-chat-surface-lg data-[swipe-direction=down]:after:inset-x-0 data-[swipe-direction=down]:after:top-full data-[swipe-direction=down]:after:h-12 data-[swipe-direction=down]:data-[state=open]:anim-drawer-in-bottom data-[swipe-direction=down]:data-[state=closed]:anim-drawer-out-bottom'
const TOP =
  'data-[swipe-direction=up]:w-full data-[swipe-direction=up]:h-full data-[swipe-direction=up]:max-h-[96%] data-[swipe-direction=up]:border-b data-[swipe-direction=up]:rounded-b-chat-surface-lg data-[swipe-direction=up]:after:inset-x-0 data-[swipe-direction=up]:after:bottom-full data-[swipe-direction=up]:after:h-12 data-[swipe-direction=up]:data-[state=open]:anim-drawer-in-top data-[swipe-direction=up]:data-[state=closed]:anim-drawer-out-top'
const LEFT =
  'data-[swipe-direction=left]:w-full data-[swipe-direction=left]:max-w-100 data-[swipe-direction=left]:border-r data-[swipe-direction=left]:rounded-r-chat-surface-lg data-[swipe-direction=left]:after:inset-y-0 data-[swipe-direction=left]:after:right-full data-[swipe-direction=left]:after:w-12 data-[swipe-direction=left]:data-[state=open]:anim-drawer-in-left data-[swipe-direction=left]:data-[state=closed]:anim-drawer-out-left'
const RIGHT =
  'data-[swipe-direction=right]:w-full data-[swipe-direction=right]:max-w-100 data-[swipe-direction=right]:border-l data-[swipe-direction=right]:rounded-l-chat-surface-lg data-[swipe-direction=right]:after:inset-y-0 data-[swipe-direction=right]:after:left-full data-[swipe-direction=right]:after:w-12 data-[swipe-direction=right]:data-[state=open]:anim-drawer-in-right data-[swipe-direction=right]:data-[state=closed]:anim-drawer-out-right'
const GRABBER = 'group shrink-0 flex justify-center py-5 cursor-grab active:cursor-grabbing touch-none select-none'
const GRABBER_INDICATOR = 'w-10 h-1 rounded-chat-pill bg-chat-line-2 trans-bg group-hover:bg-chat-text-3'
const HEADER = 'shrink-0 px-4 pt-4 flex items-center gap-2'
const TITLE = 'text-chat-text-hi text-sm font-semibold m-0 flex-1 min-w-0'
const DESCRIPTION = 'text-chat-text-2 text-chat-xs m-0'
const BODY = 'flex-1 min-h-0 min-w-0 p-4 overflow-x-auto overflow-y-auto overscroll-contain'
const SWIPE_DIRECTION = {bottom: 'down', top: 'up', start: 'start', end: 'end'} as const

type Placement = keyof typeof SWIPE_DIRECTION

type RootProps = Omit<ComponentProps<typeof Ark.Root>, 'onOpenChange' | 'onSnapPointChange'> & {
  onOpenChange?: (details: DrawerOpenChangeDetails, change: ChangeDetails) => void
  onSnapPointChange?: (details: DrawerSnapPointChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly dir?: never; readonly getRootNode?: never}): JSX.Element {
  const [machine, rest] = splitProps(props, drawer.props)
  const service = useMachine({machine: drawer, props: machine, agent: {actions: ['setOpen', 'setSnapPoint']}})
  const api = createMemo(() => drawer.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

function Backdrop(props: ComponentProps<typeof Ark.Backdrop> & {contained?: boolean}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'contained'])
  return (
    <Ark.Backdrop
      {...rest}
      class={`${local.contained ? PLACE.contained : PLACE.page}  ${BACKDROP}  ${local.class ?? ''}`}
    />
  )
}

function Positioner(props: ComponentProps<typeof Ark.Positioner> & {contained?: boolean}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'contained'])
  return (
    <Ark.Positioner
      {...rest}
      class={`${local.contained ? PLACE.contained : PLACE.page}  ${POSITIONER}  ${local.class ?? ''}`}
    />
  )
}

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={`${CONTENT}  ${BOTTOM}  ${TOP}  ${LEFT}  ${RIGHT}  ${local.class ?? ''}`} />
}

function Grabber(props: ComponentProps<typeof Ark.Grabber>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Grabber {...rest} class={`${GRABBER}  ${local.class ?? ''}`} />
}

function GrabberIndicator(props: ComponentProps<typeof Ark.GrabberIndicator>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.GrabberIndicator {...rest} class={`${GRABBER_INDICATOR}  ${local.class ?? ''}`} />
}

function Header(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div {...rest} class={`${HEADER}  ${local.class ?? ''}`} />
}

function Title(props: ComponentProps<typeof Ark.Title>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Title {...rest} class={`${TITLE}  ${local.class ?? ''}`} />
}

function Description(props: ComponentProps<typeof Ark.Description>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Description {...rest} class={`${DESCRIPTION}  ${local.class ?? ''}`} />
}

function Body(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div {...rest} class={`${BODY}  ${local.class ?? ''}`} />
}

function CloseTrigger(props: Omit<ComponentProps<typeof Ark.CloseTrigger>, 'asChild' | 'children'>): JSX.Element {
  const [local, rest] = splitProps(props, ['aria-label', 'class'])
  return (
    <Ark.CloseTrigger
      {...rest}
      aria-label={local['aria-label'] ?? 'Close'}
      asChild={(triggerProps) => (
        <Button {...triggerProps()} variant="ghost" size="icon" class={`shrink-0 ${local.class ?? ''}`}>
          <X size={16} aria-hidden="true" />
        </Button>
      )}
    />
  )
}

function Place(props: {contained: boolean; children: JSX.Element}): JSX.Element {
  return (
    <Show when={props.contained} fallback={<LayerPortal>{props.children}</LayerPortal>}>
      {props.children}
    </Show>
  )
}

type DrawerName = {title: string; label?: never} | {label: string; title?: never}

function ReadyMadeDrawer(
  props: DrawerName & {
    open: boolean
    onOpenChange?: (open: boolean) => void
    placement?: Placement
    snapPoints?: drawer.SnapPoint[]
    contained?: boolean
    children: JSX.Element
  },
): JSX.Element {
  const placement = () => props.placement ?? 'bottom'
  return (
    <Root
      open={props.open}
      onOpenChange={(details) => props.onOpenChange?.(details.open)}
      swipeDirection={SWIPE_DIRECTION[placement()]}
      snapPoints={props.snapPoints}
      modal={false}
      trapFocus
    >
      <Place contained={props.contained ?? false}>
        <Backdrop contained={props.contained} />
        <Positioner contained={props.contained}>
          <Content aria-label={props.title === undefined ? props.label : undefined}>
            <Show when={placement() === 'bottom'}>
              <Grabber>
                <GrabberIndicator />
              </Grabber>
            </Show>
            <Header>
              <Show when={props.title} fallback={<span class="flex-1" />}>
                {(title) => <Title>{title()}</Title>}
              </Show>
              <CloseTrigger />
            </Header>
            <Body>{props.children}</Body>
            <Show when={placement() === 'top'}>
              <Grabber>
                <GrabberIndicator />
              </Grabber>
            </Show>
          </Content>
        </Positioner>
      </Place>
    </Root>
  )
}

export const Drawer = Object.assign(ReadyMadeDrawer, {
  ...Ark,
  Root,
  Portal: LayerPortal,
  Backdrop,
  Positioner,
  Content,
  Grabber,
  GrabberIndicator,
  Header,
  Title,
  Description,
  Body,
  CloseTrigger,
})
