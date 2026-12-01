import {createMemo, splitProps, type Accessor, type ComponentProps} from 'solid-js'
import {Popover as Ark} from '@ark-ui/solid/popover'
import * as popover from '@zag-js/popover'
import {normalizeProps, type PropTypes} from '@zag-js/solid'
import {z} from 'zod'
import {LIST_PANEL} from './list-panel.js'
import {agentAction, agentService, rootMachineKeys, machineElement, useKitService, useMachineAgent} from './agent.js'

const CONTENT =
  'hidden data-[state=open]:flex flex-col min-h-0 data-[state=open]:anim-pop z-[2147483647] rounded-chat-surface-lg bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg focus-visible:outline-none'
const LIST_CONTENT = `hidden data-[state=open]:flex flex-col min-h-0 data-[state=open]:anim-combo ${LIST_PANEL}`
const POSITIONER = 'flex flex-col'
const POSITIONING = {strategy: 'fixed', placement: 'top-end', gutter: 8, fitViewport: true} as const

export type PopoverMachine = Accessor<popover.Api<PropTypes>>

export function usePopover(props: Partial<popover.Props> = {}): PopoverMachine {
  const service = useKitService(popover.machine, () => ({
    ...props,
    positioning: {...POSITIONING, ...props.positioning},
    onOpenChange: (details: popover.OpenChangeDetails) => {
      changed('open', details.open)
      props.onOpenChange?.(details)
    },
  }))
  const api = createMemo(() => popover.connect(service, normalizeProps))
  const agent = createMemo(() => popover.connect(agentService(service), normalizeProps))
  const changed = useMachineAgent(() => service, {
    kind: 'popover',
    element: () => machineElement(service, api().getTriggerProps().id),
    state: () => ({open: api().open}),
    actions: {setOpen: agentAction(z.tuple([z.boolean()]), (open) => agent().setOpen(open))},
  })
  return api
}

function Root(props: ComponentProps<typeof Ark.Root>) {
  const [machine, rest] = splitProps(props, rootMachineKeys(popover.props))
  const api = usePopover(machine)
  return <Ark.RootProvider value={api} {...rest} />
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

export const Popover = Object.assign({}, Ark, {Root, Positioner, Content, ListContent})
export type PopoverApi = typeof Popover
