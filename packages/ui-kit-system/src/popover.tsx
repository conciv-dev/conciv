import {mergeProps, splitProps, type ComponentProps} from 'solid-js'
import {
  Popover as Ark,
  type PopoverOpenChangeDetails,
  type UsePopoverProps,
  type UsePopoverReturn,
} from '@ark-ui/solid/popover'
import * as popover from '@zag-js/popover'
import {defineAgent, useAgent, type ChangeDetails} from './agent/define-agent.js'
import {LIST_PANEL} from './list-panel.js'

const CONTENT =
  'hidden data-[state=open]:flex flex-col min-h-0 data-[state=open]:anim-pop z-[2147483647] rounded-chat-surface-lg bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg focus-visible:outline-none'
const LIST_CONTENT = `hidden data-[state=open]:flex flex-col min-h-0 data-[state=open]:anim-combo ${LIST_PANEL}`
const POSITIONER = 'flex flex-col'
const POSITIONING = {strategy: 'fixed', placement: 'top-end', gutter: 8, fitViewport: true} as const

const agent = defineAgent({
  name: 'popover',
  machine: popover.machine,
  connect: popover.connect,
  actions: ['setOpen'],
  props: popover.props,
})

const machineKeys = popover.props.filter(
  (key): key is Exclude<(typeof popover.props)[number], 'dir' | 'getRootNode' | 'onOpenChange'> =>
    key !== 'dir' && key !== 'getRootNode' && key !== 'onOpenChange',
)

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

function Root(props: RootProps) {
  const [changes, machine, rest] = splitProps(props, ['onOpenChange'], machineKeys)
  const api = useAgent({agent, changes, props: withPositioning(machine)})
  return <Ark.RootProvider value={api} {...rest} />
}

export type PopoverMachine = UsePopoverReturn

export function usePopover(props: UsePopoverProps = {}): PopoverMachine {
  return useAgent({agent, props: withPositioning(props)})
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
