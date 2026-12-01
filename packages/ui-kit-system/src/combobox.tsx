import {createMemo, splitProps, type Accessor, type ComponentProps} from 'solid-js'
import {Combobox as Ark} from '@ark-ui/solid/combobox'
import * as combobox from '@zag-js/combobox'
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

function useCombobox(props: Partial<combobox.Props>): Accessor<combobox.Api<PropTypes>> {
  const field = useFieldMachineProps('input')
  const service = useKitService(combobox.machine, () => ({
    ...field(),
    ...props,
    onValueChange: (details: combobox.ValueChangeDetails) => {
      changed('value', details.value)
      props.onValueChange?.(details)
    },
    onOpenChange: (details: combobox.OpenChangeDetails) => {
      changed('open', details.open)
      props.onOpenChange?.(details)
    },
    onInputValueChange: (details: combobox.InputValueChangeDetails) => {
      changed('inputValue', details.inputValue)
      props.onInputValueChange?.(details)
    },
  }))
  const api = createMemo(() => combobox.connect(service, normalizeProps))
  const agent = createMemo(() => combobox.connect(agentService(service), normalizeProps))
  const changed = useMachineAgent(() => service, {
    kind: 'combobox',
    element: () => machineElement(service, api().getInputProps().id),
    state: () => ({open: api().open, value: api().value, inputValue: api().inputValue, disabled: api().disabled}),
    items: () =>
      api().collection.items.map((item) => ({
        value: api().collection.getItemValue(item) ?? '',
        label: api().collection.stringifyItem(item) ?? '',
      })),
    actions: {
      setOpen: agentAction(z.tuple([z.boolean()]), (open) => agent().setOpen(open)),
      setValue: agentAction(
        z.tuple([z.union([z.string().transform((value) => [value]), z.array(z.string())])]),
        (value) => agent().setValue(value),
      ),
      clearValue: agentAction(z.tuple([]), () => agent().clearValue()),
      setInputValue: agentAction(z.tuple([z.string()]), (value) => agent().setInputValue(value)),
    },
  })
  return api
}

function Root(props: ComponentProps<typeof Ark.Root>) {
  const [machine, rest] = splitProps(props, rootMachineKeys(combobox.props))
  return <Ark.RootProvider value={useCombobox(machine)} {...rest} />
}

export const Combobox = Object.assign({}, Ark, {
  Root,
  Input: nativeFocusPart(Ark.Input, 'input'),
  Trigger: nativeFocusPart(Ark.Trigger, 'button'),
})
