import {cn} from './utils/cn.js'
import * as popover from '@zag-js/popover'
import {LIST_PANEL} from './list-panel.js'
import {POPUP_IN} from './popup-classes.js'
import {LayerPortal} from './layer-portal.js'
import {describeAnatomy} from './agent/anatomy.js'
import {type ChangeDetails, useMachine} from './agent/use-machine.js'
import {type ComponentProps, createMemo, mergeProps, splitProps} from 'solid-js'
import {
  Popover as Ark,
  type PopoverOpenChangeDetails,
  type UsePopoverProps,
  type UsePopoverReturn,
} from '@ark-ui/solid/popover'

const popoverMachine = {...popover, described: describeAnatomy(popover.anatomy.build())}

const CONTENT = `not-data-open:hidden data-open:flex flex-col min-h-0 ${POPUP_IN} z-dropdown rounded-xl bg-base color-base border border-base shadow-lg focus-visible:outline-none`
const LIST_CONTENT = `not-data-open:hidden data-open:flex flex-col min-h-0 ${POPUP_IN} ${LIST_PANEL}`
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
  const service = useMachine({machine: popoverMachine, props: withPositioning(machine), agent: {actions: ['setOpen']}})
  const api = createMemo(() => popover.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

export type PopoverMachine = UsePopoverReturn

export function usePopover(props: UsePopoverProps = {}): PopoverMachine {
  const service = useMachine({machine: popoverMachine, props: withPositioning(props), agent: {actions: ['setOpen']}})
  return createMemo(() => popover.connect(service, service.normalize))
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>) {
  const [local, rest] = splitProps(props, ['class'])
  return (
    <LayerPortal>
      <Ark.Positioner {...rest} class={cn(POSITIONER, local.class)} />
    </LayerPortal>
  )
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={cn(CONTENT, local.class)} />
}

function ListContent(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={cn(LIST_CONTENT, local.class)} />
}

export const Popover = {...Ark, Root, Positioner, Content, ListContent}
export type PopoverApi = typeof Popover
