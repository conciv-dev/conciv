import {cn} from './utils/cn.js'
import {Button} from './button.js'
import X from 'lucide-solid/icons/x'
import * as dialog from '@zag-js/dialog'
import {LayerPortal} from './layer-portal.js'
import {describeAnatomy} from './agent/anatomy.js'
import {type ChangeDetails, useMachine} from './agent/use-machine.js'
import {Dialog as Ark, type DialogOpenChangeDetails} from '@ark-ui/solid/dialog'
import {type ComponentProps, createMemo, type JSX, Show, splitProps} from 'solid-js'

const dialogMachine = {...dialog, described: describeAnatomy(dialog.anatomy.build())}

const LAYER = 'fixed z-modal'
const BACKDROP =
  'fixed inset-0 z-modal bg-backdrop data-open:animate-chat-backdrop-in data-open:motion-reduce:animate-none data-closed:animate-chat-backdrop-out data-closed:motion-reduce:animate-none'
const POSITIONER = 'fixed inset-0 z-modal flex items-start justify-center p-4 overflow-y-auto'
const CONTENT_BASE =
  'my-auto max-w-[calc(100vw-2rem)] rounded-xl bg-base color-base font-sans font-normal text-base leading-chat border border-base shadow-lg overflow-hidden focus-visible:outline-none data-open:anim-presence-in data-closed:anim-presence-out'
const SHELL = 'flex flex-col min-h-0 max-h-[calc(100dvh-2rem)]'
const HEADER = 'shrink-0 px-4 pt-4 flex items-center gap-2'
const TITLE = 'color-base text-base font-semibold margin-reset flex-1 min-w-0'
const BODY = 'flex-1 min-h-0 min-w-0 p-4 overflow-x-auto overflow-y-auto'
const FOOTER = 'shrink-0 px-4 pb-4'
const CONTENT_SIZE = {
  md: 'w-sm',
  lg: 'w-[min(34rem,calc(100vw-2rem))]',
  xl: 'w-[min(75rem,calc(100vw-2rem))]',
}

type RootProps = Omit<ComponentProps<typeof Ark.Root>, 'onOpenChange'> & {
  onOpenChange?: (details: DialogOpenChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly dir?: never; readonly getRootNode?: never}): JSX.Element {
  const [machine, rest] = splitProps(props, dialog.props)
  const service = useMachine({machine: dialogMachine, props: machine, agent: {actions: ['setOpen']}})
  const api = createMemo(() => dialog.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

function Layer(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div {...rest} class={cn(LAYER, local.class)} />
}

function Backdrop(props: ComponentProps<typeof Ark.Backdrop>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Backdrop {...rest} class={cn(BACKDROP, local.class)} />
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  // oxlint-disable-next-line conciv/no-raw-positioner -- a modal portals its backdrop and its positioner together, as one subtree, so that dialog-stack can redirect both into a plugin-supplied container; a positioner that portalled itself would leave the backdrop behind
  return <Ark.Positioner data-layer="modal" {...rest} class={cn(POSITIONER, local.class)} />
}

function Content(props: ComponentProps<typeof Ark.Content> & {size?: 'md' | 'lg' | 'xl'}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'size', 'children'])
  return (
    <Ark.Content aria-modal="true" {...rest} class={cn(CONTENT_SIZE[local.size ?? 'md'], CONTENT_BASE, local.class)}>
      <div class={SHELL}>{local.children}</div>
    </Ark.Content>
  )
}

function Header(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div {...rest} class={cn(HEADER, local.class)} />
}

function Title(props: ComponentProps<typeof Ark.Title>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Title {...rest} class={cn(TITLE, local.class)} />
}

function Body(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div {...rest} class={cn(BODY, local.class)} />
}

function Footer(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div {...rest} class={cn(FOOTER, local.class)} />
}

function CloseTrigger(props: Omit<ComponentProps<typeof Ark.CloseTrigger>, 'asChild' | 'children'>): JSX.Element {
  const [local, rest] = splitProps(props, ['aria-label', 'class'])
  return (
    <Ark.CloseTrigger
      {...rest}
      aria-label={local['aria-label'] ?? 'Close'}
      asChild={(triggerProps) => (
        <Button {...triggerProps()} variant="ghost" size="icon" class={cn('shrink-0', local.class)}>
          <X aria-hidden="true" />
        </Button>
      )}
    />
  )
}

type DialogName = {title: string; label?: never} | {label: string; title?: never}

function ReadyMadeDialog(
  props: DialogName & {
    open: boolean
    onOpenChange?: (open: boolean) => void
    footer?: JSX.Element
    role?: 'dialog' | 'alertdialog'
    initialFocus?: () => HTMLElement | null
    restoreFocus?: boolean
    dismissable?: boolean
    size?: 'md' | 'lg' | 'xl'
    children: JSX.Element
  },
): JSX.Element {
  return (
    <Root
      open={props.open}
      onOpenChange={(details) => props.onOpenChange?.(details.open)}
      role={props.role ?? 'dialog'}
      modal={false}
      trapFocus
      closeOnEscape={props.dismissable ?? false}
      closeOnInteractOutside={props.dismissable ?? false}
      initialFocusEl={props.initialFocus}
      restoreFocus={props.restoreFocus ?? true}
    >
      <LayerPortal>
        <Backdrop />
        <Positioner>
          <Content size={props.size} aria-label={props.title === undefined ? props.label : undefined}>
            <Show when={props.title}>
              {(title) => (
                <Header>
                  <Title>{title()}</Title>
                </Header>
              )}
            </Show>
            <Body>{props.children}</Body>
            <Show when={props.footer}>{(footer) => <Footer>{footer()}</Footer>}</Show>
          </Content>
        </Positioner>
      </LayerPortal>
    </Root>
  )
}

export const Dialog = Object.assign(ReadyMadeDialog, {
  ...Ark,
  Root,
  Portal: LayerPortal,
  Layer,
  Backdrop,
  Positioner,
  Content,
  Title,
  Header,
  Body,
  Footer,
  CloseTrigger,
})
