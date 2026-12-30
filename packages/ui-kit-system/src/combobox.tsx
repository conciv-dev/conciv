import * as combobox from '@zag-js/combobox'
import {LayerPortal} from './layer-portal.js'
import {type ComponentProps, createMemo, splitProps} from 'solid-js'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import {type ChangeDetails, useMachine} from './agent/use-machine.js'
import {
  Combobox as Ark,
  type CollectionItem,
  type ComboboxOpenChangeDetails,
  type ComboboxRootComponentProps,
  type ComboboxValueChangeDetails,
} from '@ark-ui/solid/combobox'

const comboboxMachine = {...combobox, described: describeAnatomy(combobox.anatomy.build())}

type RootProps<Item extends CollectionItem> = ComboboxRootComponentProps<
  Item,
  {
    onValueChange?: (details: ComboboxValueChangeDetails<Item>, change: ChangeDetails) => void
    onOpenChange?: (details: ComboboxOpenChangeDetails, change: ChangeDetails) => void
  }
>

function Root<Item extends CollectionItem>(props: RootProps<Item> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, combobox.props)
  const service = useMachine({
    machine: comboboxMachine,
    props: machine,
    agent: {
      actions: ['setOpen', 'setValue', 'clearValue', 'setInputValue'],
      closed: true,
    },
  })
  const api = createMemo(() => combobox.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>) {
  return (
    <LayerPortal>
      <Ark.Positioner {...props} />
    </LayerPortal>
  )
}

export const Combobox = {
  ...Ark,
  Root,
  Positioner,
  Input: nativeFocusPart(Ark.Input, 'input'),
  Trigger: nativeFocusPart(Ark.Trigger, 'button'),
}
