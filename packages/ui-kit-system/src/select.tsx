import {createMemo, mergeProps, splitProps, type ComponentProps} from 'solid-js'
import {
  Select as Ark,
  type CollectionItem,
  type SelectOpenChangeDetails,
  type SelectRootComponentProps,
  type SelectValueChangeDetails,
} from '@ark-ui/solid/select'
import * as select from '@zag-js/select'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {CAP_TEXT, CapText} from './cap-text.js'

const TRIGGER =
  'flex items-center justify-between w-full pad-optical-1.5 [&_svg]:icon-line rounded-chat-surface-md bg-chat-sunken text-chat-text-hi text-[0.8125rem] leading-5 font-chat [border-width:1px] [border-style:solid] border-chat-line-2 cursor-pointer trans-border focus-ring data-[state=open]:border-chat-accent data-[invalid]:border-chat-danger data-[invalid]:[box-shadow:0_0_0_0.1875rem_color-mix(in_oklch,var(--chat-danger)_14%,transparent)] data-[readonly]:bg-chat-fill-soft data-[readonly]:text-chat-text-2 data-[readonly]:cursor-default data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed'
const CONTENT =
  'hidden data-[state=open]:flex data-[state=open]:anim-combo flex-col gap-0.5 z-[2147483647] min-w-[var(--reference-width)] max-h-60 overflow-y-auto rounded-chat-surface-md bg-chat-panel text-chat-text border border-chat-line shadow-chat-lg p-1 text-[0.8125rem] optical-inset-2 font-chat focus-visible:outline-none'
const ITEM =
  'flex items-center justify-between pad-optical-2 [&_svg]:icon-line rounded-chat-surface-sm text-[0.8125rem] text-chat-text-2 cursor-pointer select-none outline-none data-[highlighted]:bg-chat-fill-strong data-[highlighted]:text-chat-text data-[state=checked]:text-chat-accent data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed'
const ITEM_GROUP_LABEL = 'py-1.5 px-optical-inset text-[0.6875rem] font-chat text-chat-text-3 uppercase tracking-wide'
const LABEL = 'text-[0.75rem] text-chat-text-2 font-chat'

type RootProps<Item extends CollectionItem> = SelectRootComponentProps<
  Item,
  {
    onValueChange?: (details: SelectValueChangeDetails<Item>, change: ChangeDetails) => void
    onOpenChange?: (details: SelectOpenChangeDetails, change: ChangeDetails) => void
  }
>

function Root<Item extends CollectionItem>(props: RootProps<Item> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, select.props)
  const machineProps = mergeProps(machine, {
    get positioning(): select.PositioningOptions {
      return {strategy: 'fixed', placement: 'bottom-start', gutter: 4, ...machine.positioning}
    },
  })
  const service = useMachine({
    machine: select,
    props: machineProps,
    agent: {actions: ['setOpen', 'setValue', 'clearValue'], closed: true},
  })
  const api = createMemo(() => select.connect(service, service.normalize))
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
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.Item {...rest} class={`${ITEM}  ${local.class ?? ''}`}>
      <CapText>{local.children}</CapText>
    </Ark.Item>
  )
}

function ItemText(props: ComponentProps<typeof Ark.ItemText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemText {...rest} class={`${CAP_TEXT}  ${local.class ?? ''}`} />
}

function ValueText(props: ComponentProps<typeof Ark.ValueText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ValueText {...rest} class={`${CAP_TEXT}  ${local.class ?? ''}`} />
}

function ItemGroupLabel(props: ComponentProps<typeof Ark.ItemGroupLabel>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemGroupLabel {...rest} class={`${ITEM_GROUP_LABEL}  ${local.class ?? ''}`} />
}

function Label(props: ComponentProps<typeof Ark.Label>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Label {...rest} class={`${LABEL}  ${local.class ?? ''}`} />
}

export const Select = {...Ark, Root, Trigger, ValueText, Content, Item, ItemText, ItemGroupLabel, Label}
export {createListCollection} from '@ark-ui/solid/select'
