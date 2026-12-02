import {createMemo, splitProps} from 'solid-js'
import {
  Combobox as Ark,
  type CollectionItem,
  type ComboboxInputValueChangeDetails,
  type ComboboxOpenChangeDetails,
  type ComboboxRootComponentProps,
  type ComboboxValueChangeDetails,
} from '@ark-ui/solid/combobox'
import * as combobox from '@zag-js/combobox'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'

type RootProps<Item extends CollectionItem> = ComboboxRootComponentProps<
  Item,
  {
    onValueChange?: (details: ComboboxValueChangeDetails<Item>, change: ChangeDetails) => void
    onOpenChange?: (details: ComboboxOpenChangeDetails, change: ChangeDetails) => void
    onInputValueChange?: (details: ComboboxInputValueChangeDetails, change: ChangeDetails) => void
  }
>

function Root<Item extends CollectionItem>(props: RootProps<Item> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, combobox.props)
  const service = useMachine({
    machine: combobox,
    props: machine,
    agent: {
      actions: ['setOpen', 'setValue', 'clearValue', 'setInputValue'],
      controlled: ['open', 'value', 'inputValue'],
      closed: true,
    },
  })
  const api = createMemo(() => combobox.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

export const Combobox = {
  ...Ark,
  Root,
  Input: nativeFocusPart(Ark.Input, 'input'),
  Trigger: nativeFocusPart(Ark.Trigger, 'button'),
}
