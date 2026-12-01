import {createMemo, splitProps, type Accessor, type ComponentProps} from 'solid-js'
import {Editable as Ark} from '@ark-ui/solid/editable'
import * as editable from '@zag-js/editable'
import {normalizeProps, type PropTypes} from '@zag-js/solid'
import {z} from 'zod'
import {
  agentAction,
  agentService,
  machineElement,
  rootMachineKeys,
  useFieldMachineProps,
  useKitService,
  useMachineAgent,
} from './agent.js'

const AREA = 'flex items-center min-w-0'
const INPUT =
  'min-w-0 w-full bg-chat-fill [border:none] p-0 [font:inherit] [letter-spacing:inherit] [color:inherit] [line-height:inherit] rounded-t-chat-surface-sm outline-none [box-shadow:inset_0_-0.125rem_0_var(--chat-line)] focus-visible:[box-shadow:inset_0_-0.125rem_0_var(--chat-accent)]'

function useEditable(props: Partial<editable.Props>): Accessor<editable.Api<PropTypes>> {
  const field = useFieldMachineProps('input')
  const service = useKitService(editable.machine, () => ({
    ...field(),
    ...props,
    onValueChange: (details: editable.ValueChangeDetails) => {
      changed('value', details.value)
      props.onValueChange?.(details)
    },
    onEditChange: (details: editable.EditChangeDetails) => {
      changed('editing', details.edit)
      props.onEditChange?.(details)
    },
  }))
  const api = createMemo(() => editable.connect(service, normalizeProps))
  const agent = createMemo(() => editable.connect(agentService(service), normalizeProps))
  const changed = useMachineAgent(() => service, {
    kind: 'editable',
    element: () => machineElement(service, api().getRootProps().id),
    named: () => machineElement(service, api().getInputProps().id),
    state: () => ({value: api().value, editing: api().editing}),
    actions: {
      setValue: agentAction(z.tuple([z.string()]), (value) => agent().setValue(value)),
      edit: agentAction(z.tuple([]), () => agent().edit()),
      cancel: agentAction(z.tuple([]), () => agent().cancel()),
      submit: agentAction(z.tuple([]), () => agent().submit()),
    },
  })
  return api
}

function Root(props: ComponentProps<typeof Ark.Root>) {
  const [machine, rest] = splitProps(props, rootMachineKeys(editable.props))
  const api = useEditable(machine)
  return <Ark.RootProvider value={api} {...rest} />
}

function Area(props: ComponentProps<typeof Ark.Area>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Area {...rest} class={`${AREA}  ${local.class ?? ''}`} />
}

function Input(props: Omit<ComponentProps<typeof Ark.Input>, 'onKeyDown'>) {
  const [local, rest] = splitProps(props, ['class'])
  return (
    <Ark.Input
      {...rest}
      class={`${INPUT}  ${local.class ?? ''}`}
      onKeyDown={(event) => event.key === 'Escape' && event.stopPropagation()}
    />
  )
}

export const Editable = Object.assign({}, Ark, {Root, Area, Input})
