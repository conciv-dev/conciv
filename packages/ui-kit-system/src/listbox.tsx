import {splitProps, type ComponentProps} from 'solid-js'
import {
  Listbox as Ark,
  type CollectionItem,
  type ListboxRootComponentProps,
  type ListboxValueChangeDetails,
} from '@ark-ui/solid/listbox'
import type {Machine, MachineSchema} from '@zag-js/core'
import * as listbox from '@zag-js/listbox'
import type {PropTypes} from '@zag-js/solid'
import {defineAgent, useAgent, type Agent, type ChangeDetails} from './agent/define-agent.js'
import {nativeFocusPart} from './native-focus.js'

const CONTENT = 'flex flex-col outline-none rounded-chat-surface-sm focus-ring'
const ITEM =
  'flex items-center gap-3 py-2 px-2.5 rounded-chat-surface-sm cursor-pointer select-none outline-none trans-bg hover:bg-chat-fill data-[highlighted]:bg-chat-fill data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed'

type ListboxSchema = listbox.Machine extends Machine<infer Schema extends MachineSchema> ? Schema : never

export const listboxAgent: Agent<ListboxSchema, listbox.Api<PropTypes>> = defineAgent({
  name: 'listbox',
  anatomy: listbox.anatomy,
  machine: listbox.machine,
  connect: listbox.connect,
  actions: ['setValue', 'clearValue', 'selectAll'],
  closed: true,
  props: listbox.props,
})

type RootProps<Item extends CollectionItem> = ListboxRootComponentProps<
  Item,
  {onValueChange?: (details: ListboxValueChangeDetails<Item>, change: ChangeDetails) => void}
>

function Root<Item extends CollectionItem>(props: RootProps<Item> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, listbox.props)
  const agent = useAgent({agent: listboxAgent, props: machine})
  return <Ark.RootProvider value={agent.api} {...rest} />
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={`${CONTENT}  ${local.class ?? ''}`} />
}

function Item(props: ComponentProps<typeof Ark.Item>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Item {...rest} class={`${ITEM}  ${local.class ?? ''}`} />
}

export const Listbox = {
  ...Ark,
  Root,
  Content: nativeFocusPart(Content, 'div'),
  Item,
  Input: nativeFocusPart(Ark.Input, 'input'),
}
