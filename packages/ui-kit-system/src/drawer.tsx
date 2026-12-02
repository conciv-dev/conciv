import {splitProps, type ComponentProps, type JSX} from 'solid-js'
import {Drawer as Ark} from '@ark-ui/solid/drawer'
import X from 'lucide-solid/icons/x'
import {Button} from './button.js'
import {LayerPortal} from './layer-portal.js'

const TOP_LAYER = 'z-[2147483647]'
const BACKDROP = 'fixed inset-0 z-[2147483646] [background:var(--chat-backdrop)]'
const POSITIONER = `fixed inset-x-0 bottom-0 ${TOP_LAYER} flex justify-center`
const CONTENT =
  'relative w-full max-h-[70dvh] flex flex-col min-h-0 overflow-y-auto rounded-t-chat-surface-lg bg-chat-panel text-chat-text font-chat font-normal text-[0.875rem] leading-[1.45] border border-b-0 border-chat-line shadow-chat-lg p-4 focus-visible:outline-none data-[state=open]:anim-rise data-[state=closed]:anim-presence-out'
const TITLE = 'text-chat-text-hi text-sm font-semibold m-0 min-w-0'
const CLOSE = 'absolute top-2 right-2'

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

function Content(props: ComponentProps<typeof Ark.Content>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={`${CONTENT}  ${local.class ?? ''}`} />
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
  Title,
  CloseTrigger,
})
