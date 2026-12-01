import {createMemo, mergeProps, splitProps, type Accessor, type ComponentProps} from 'solid-js'
import {Select as Ark} from '@ark-ui/solid/select'
import * as select from '@zag-js/select'
import {normalizeProps, type PropTypes} from '@zag-js/solid'
import {z} from 'zod'
import {nativeFocusPart} from './native-focus.js'
import {
  agentAction,
  agentService,
  machineElement,
  useFieldMachineProps,
  useKitService,
  useMachineAgent,
  rootMachineKeys,
} from './agent.js'

const TRIGGER =
  'flex items-center justify-between gap-2 w-full py-1.25 px-2.5 rounded-chat-surface-md bg-chat-sunken text-chat-text-hi text-[0.8125rem] leading-5 font-chat [border-width:1px] [border-style:solid] border-chat-line-2 cursor-pointer trans-border focus-ring data-[state=open]:border-chat-accent data-[invalid]:border-chat-danger data-[invalid]:[box-shadow:0_0_0_0.1875rem_color-mix(in_oklch,var(--chat-danger)_14%,transparent)] data-[readonly]:bg-chat-fill-soft data-[readonly]:text-chat-text-2 data-[readonly]:cursor-default data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed'
const CONTENT =
  'hidden data-[state=open]:flex data-[state=open]:anim-combo flex-col gap-0.5 z-[2147483647] min-w-[var(--reference-width)] max-h-60 overflow-y-auto rounded-chat-surface-md bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg p-1 font-chat focus-visible:outline-none'
const ITEM =
  'flex items-center justify-between gap-2 min-h-8 py-1.5 px-2.5 rounded-chat-surface-sm text-[0.8125rem] text-chat-text-2 cursor-pointer select-none outline-none data-[highlighted]:bg-chat-fill-strong data-[highlighted]:text-chat-text data-[state=checked]:text-chat-accent data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed'
const ITEM_GROUP_LABEL = 'py-1.5 px-2.5 text-[0.6875rem] font-chat text-chat-text-3 uppercase tracking-wide'
const LABEL = 'text-[0.75rem] text-chat-text-2 font-chat'

function useSelect(props: Partial<select.Props>): Accessor<select.Api<PropTypes>> {
  const field = useFieldMachineProps('hiddenSelect')
  const service = useKitService(select.machine, () => ({
    ...field(),
    ...props,
    onValueChange: (details: select.ValueChangeDetails) => {
      changed('value', details.value)
      props.onValueChange?.(details)
    },
    onOpenChange: (details: select.OpenChangeDetails) => {
      changed('open', details.open)
      props.onOpenChange?.(details)
    },
  }))
  const api = createMemo(() => select.connect(service, normalizeProps))
  const agent = createMemo(() => select.connect(agentService(service), normalizeProps))
  const changed = useMachineAgent(() => service, {
    kind: 'select',
    element: () => machineElement(service, api().getTriggerProps().id),
    state: () => ({open: api().open, value: api().value, disabled: api().disabled}),
    items: () =>
      api().collection.items.map((item) => ({
        value: api().collection.getItemValue(item) ?? '',
        label: api().collection.stringifyItem(item) ?? '',
      })),
    closed: true,
    actions: {
      setOpen: agentAction(z.tuple([z.boolean()]), (open) => agent().setOpen(open)),
      setValue: agentAction(
        z.tuple([z.union([z.string().transform((value) => [value]), z.array(z.string())])]),
        (value) => agent().setValue(value),
      ),
      clearValue: agentAction(z.tuple([]), () => agent().clearValue()),
    },
  })
  return api
}

function Root(props: ComponentProps<typeof Ark.Root>) {
  const [local, machine, rest] = splitProps(props, ['positioning'], rootMachineKeys(select.props))
  const api = useSelect(
    mergeProps(machine, {
      get positioning() {
        return {strategy: 'fixed' as const, placement: 'bottom-start' as const, gutter: 4, ...local.positioning}
      },
    }),
  )
  return <Ark.RootProvider value={api} {...rest} />
}

const NativeTrigger = nativeFocusPart(Ark.Trigger, 'button')

function Trigger(props: ComponentProps<typeof Ark.Trigger>) {
  const [local, rest] = splitProps(props, ['class'])
  return <NativeTrigger {...rest} class={`${TRIGGER}  ${local.class ?? ''}`} />
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={`${CONTENT}  ${local.class ?? ''}`} />
}

function Item(props: ComponentProps<typeof Ark.Item>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Item {...rest} class={`${ITEM}  ${local.class ?? ''}`} />
}

function ItemGroupLabel(props: ComponentProps<typeof Ark.ItemGroupLabel>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemGroupLabel {...rest} class={`${ITEM_GROUP_LABEL}  ${local.class ?? ''}`} />
}

function Label(props: ComponentProps<typeof Ark.Label>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Label {...rest} class={`${LABEL}  ${local.class ?? ''}`} />
}

export const Select = Object.assign({}, Ark, {Root, Trigger, Content, Item, ItemGroupLabel, Label})
export {createListCollection} from '@ark-ui/solid/select'
