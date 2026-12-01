import {splitProps} from 'solid-js'
import {
  Combobox as Ark,
  type CollectionItem,
  type ComboboxOpenChangeDetails,
  type ComboboxRootComponentProps,
  type ComboboxValueChangeDetails,
} from '@ark-ui/solid/combobox'
import * as combobox from '@zag-js/combobox'
import {defineAgent, useAgent, type ChangeDetails} from './agent/define-agent.js'
import {nativeFocusPart} from './native-focus.js'

const agent = defineAgent({
  name: 'combobox',
  anatomy: combobox.anatomy,
  machine: combobox.machine,
  connect: combobox.connect,
  actions: ['setOpen', 'setValue', 'clearValue', 'setInputValue'],
  closed: true,
  defaults: {open: false},
  props: combobox.props,
  fieldIds: (ids) => ({label: ids.label, input: ids.control}),
})

type RootProps<Item extends CollectionItem> = ComboboxRootComponentProps<
  Item,
  {
    onValueChange?: (details: ComboboxValueChangeDetails<Item>, change: ChangeDetails) => void
    onOpenChange?: (details: ComboboxOpenChangeDetails, change: ChangeDetails) => void
  }
>

function Root<Item extends CollectionItem>(props: RootProps<Item> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, combobox.props)
  const comboboxAgent = useAgent({agent, props: machine})
  return <Ark.RootProvider value={comboboxAgent.api} {...rest} />
}

export const Combobox = {
  ...Ark,
  Root,
  Input: nativeFocusPart(Ark.Input, 'input'),
  Trigger: nativeFocusPart(Ark.Trigger, 'button'),
}
