import {createMemo, mergeProps, splitProps, type ComponentProps} from 'solid-js'
import {
  Popover as Ark,
  type PopoverOpenChangeDetails,
  type UsePopoverProps,
  type UsePopoverReturn,
} from '@ark-ui/solid/popover'
import * as popover from '@zag-js/popover'
import {normalizeProps} from '@zag-js/solid'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {LIST_PANEL} from './list-panel.js'

const CONTENT =
  'hidden data-[state=open]:flex flex-col min-h-0 data-[state=open]:anim-pop z-[2147483647] rounded-chat-surface-lg bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg focus-visible:outline-none'
const LIST_CONTENT = `hidden data-[state=open]:flex flex-col min-h-0 data-[state=open]:anim-combo ${LIST_PANEL}`
const POSITIONER = 'flex flex-col'
const POSITIONING = {strategy: 'fixed', placement: 'top-end', gutter: 8, fitViewport: true} as const

function withPositioning<Props extends {positioning?: popover.PositioningOptions | undefined}>(props: Props) {
  return mergeProps(props, {
    get positioning(): popover.PositioningOptions {
      return {...POSITIONING, ...props.positioning}
    },
  })
}

type RootProps = Omit<ComponentProps<typeof Ark.Root>, 'onOpenChange'> & {
  onOpenChange?: (details: PopoverOpenChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly dir?: never; readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, popover.props)
  const service = useMachine({machine: popover, props: withPositioning(machine), agent: {actions: ['setOpen']}})
  const api = createMemo(() => popover.connect(service, normalizeProps))
  return <Ark.RootProvider value={api} {...rest} />
}

export type PopoverMachine = UsePopoverReturn

export function usePopover(props: UsePopoverProps = {}): PopoverMachine {
  const service = useMachine({machine: popover, props: withPositioning(props), agent: {actions: ['setOpen']}})
  return createMemo(() => popover.connect(service, normalizeProps))
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Positioner {...rest} class={[POSITIONER, local.class].filter(Boolean).join(' ')} />
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={[CONTENT, local.class].filter(Boolean).join(' ')} />
}

function ListContent(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={[LIST_CONTENT, local.class].filter(Boolean).join(' ')} />
}

export const Popover = {...Ark, Root, Positioner, Content, ListContent}
export type PopoverApi = typeof Popover
