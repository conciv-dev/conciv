import {splitProps, type ComponentProps, type JSX} from 'solid-js'
import {Drawer as Ark} from '@ark-ui/solid/drawer'
import X from 'lucide-solid/icons/x'
import {Button} from './button.js'
import {LayerPortal} from './layer-portal.js'

const TOP_LAYER = 'z-[2147483647]'
const BACKDROP =
  'fixed inset-0 z-[2147483646] [background:var(--chat-backdrop)] data-[state=open]:anim-backdrop-in data-[state=closed]:anim-backdrop-out'
const POSITIONER = `fixed inset-0 ${TOP_LAYER} flex [&[hidden]]:hidden items-end justify-center data-[swipe-direction=up]:items-start data-[swipe-direction=left]:items-stretch data-[swipe-direction=left]:justify-start data-[swipe-direction=right]:items-stretch data-[swipe-direction=right]:justify-end`
const CONTENT =
  'relative w-full max-h-[70dvh] flex flex-col min-h-0 bg-chat-panel text-chat-text font-chat font-normal text-[0.875rem] leading-[1.45] border border-chat-line shadow-chat-lg focus-visible:outline-none trans-drawer data-[state=open]:anim-drawer-in data-[state=closed]:anim-drawer-out after:content-[""] after:absolute after:bg-inherit after:pointer-events-none data-[swipe-direction=down]:rounded-t-chat-surface-lg data-[swipe-direction=down]:border-b-0 data-[swipe-direction=down]:after:inset-x-0 data-[swipe-direction=down]:after:top-full data-[swipe-direction=down]:after:h-12 data-[swipe-direction=up]:rounded-b-chat-surface-lg data-[swipe-direction=up]:border-t-0 data-[swipe-direction=up]:[--drawer-enter-y:-100%] data-[swipe-direction=up]:after:inset-x-0 data-[swipe-direction=up]:after:bottom-full data-[swipe-direction=up]:after:h-12 data-[swipe-direction=left]:max-h-none data-[swipe-direction=left]:max-w-100 data-[swipe-direction=left]:rounded-r-chat-surface-lg data-[swipe-direction=left]:border-l-0 data-[swipe-direction=left]:[--drawer-enter-x:-100%] data-[swipe-direction=left]:[--drawer-enter-y:0] data-[swipe-direction=left]:after:inset-y-0 data-[swipe-direction=left]:after:right-full data-[swipe-direction=left]:after:w-12 data-[swipe-direction=right]:max-h-none data-[swipe-direction=right]:max-w-100 data-[swipe-direction=right]:rounded-l-chat-surface-lg data-[swipe-direction=right]:border-r-0 data-[swipe-direction=right]:[--drawer-enter-x:100%] data-[swipe-direction=right]:[--drawer-enter-y:0] data-[swipe-direction=right]:after:inset-y-0 data-[swipe-direction=right]:after:left-full data-[swipe-direction=right]:after:w-12'
const BODY = 'flex flex-col flex-1 min-h-0 px-4 pt-1 pb-4 overflow-y-auto overscroll-y-contain'
const GRABBER =
  'group flex items-center justify-center shrink-0 w-full pt-5 pb-4 cursor-grab active:cursor-grabbing touch-none select-none'
const GRABBER_INDICATOR = 'w-10 h-1 rounded-full bg-chat-fill-strong trans-bg group-hover:bg-chat-text-3'
const HEADER = 'shrink-0 flex items-center gap-2'
const TITLE = 'text-chat-text-hi text-sm font-semibold m-0 flex-1 min-w-0'
const CLOSE = 'shrink-0'

function Root(props: ComponentProps<typeof Ark.Root>): JSX.Element {
  return <Ark.Root {...props} />
}

function Backdrop(props: ComponentProps<typeof Ark.Backdrop>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Backdrop {...rest} class={`${BACKDROP}  ${local.class ?? ''}`} />
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Positioner {...rest} class={`${POSITIONER}  ${local.class ?? ''}`} />
}

function Grabber(props: ComponentProps<typeof Ark.Grabber>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Grabber {...rest} class={`${GRABBER}  ${local.class ?? ''}`} />
}

function GrabberIndicator(props: ComponentProps<typeof Ark.GrabberIndicator>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.GrabberIndicator {...rest} class={`${GRABBER_INDICATOR}  ${local.class ?? ''}`} />
}

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.Content {...rest} class={`${CONTENT}  ${local.class ?? ''}`}>
      <Grabber>
        <GrabberIndicator />
      </Grabber>
      <div class={BODY}>{local.children}</div>
    </Ark.Content>
  )
}

function Header(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div {...rest} class={`${HEADER}  ${local.class ?? ''}`} />
}

function Title(props: ComponentProps<typeof Ark.Title>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Title {...rest} class={`${TITLE}  ${local.class ?? ''}`} />
}

function CloseTrigger(props: Omit<ComponentProps<typeof Ark.CloseTrigger>, 'asChild' | 'children'>): JSX.Element {
  const [local, rest] = splitProps(props, ['aria-label', 'class'])
  return (
    <Ark.CloseTrigger
      {...rest}
      aria-label={local['aria-label'] ?? 'Close'}
      asChild={(triggerProps) => (
        <Button {...triggerProps()} variant="ghost" size="icon" class={`${CLOSE}  ${local.class ?? ''}`}>
          <X size={16} aria-hidden="true" />
        </Button>
      )}
    />
  )
}

export const Drawer = Object.assign({}, Ark, {
  Root,
  Portal: LayerPortal,
  Backdrop,
  Positioner,
  Content,
  Grabber,
  GrabberIndicator,
  Header,
  Title,
  CloseTrigger,
})
