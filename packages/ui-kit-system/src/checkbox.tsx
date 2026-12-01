import {createMemo, mergeProps, splitProps, type Accessor, type JSX} from 'solid-js'
import {Checkbox as Ark, useCheckboxGroupContext} from '@ark-ui/solid/checkbox'
import * as checkbox from '@zag-js/checkbox'
import {normalizeProps, type PropTypes} from '@zag-js/solid'
import Check from 'lucide-solid/icons/check'
import {z} from 'zod'
import {nativeFocusPart} from './native-focus.js'
import {
  agentAction,
  agentService,
  machineElement,
  useFieldMachineProps,
  useKitService,
  useMachineAgent,
} from './agent.js'

const ROOT =
  'inline-flex items-center gap-2 min-h-8 cursor-pointer select-none font-chat data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed data-[readonly]:cursor-default'
const CONTROL =
  'grid place-items-center shrink-0 size-4 rounded-[0.25rem] [border:1px_solid_var(--chat-line-2)] text-chat-on-accent trans-cbb data-[state=checked]:bg-chat-accent data-[state=checked]:border-chat-accent data-[invalid]:border-chat-danger data-[focus-visible]:[outline:0.125rem_solid_var(--chat-accent)] data-[focus-visible]:[outline-offset:0.125rem]'
const INDICATOR = 'size-3 data-[state=checked]:anim-presence-in'
const LABEL = 'text-[0.8125rem] text-chat-text'

const HiddenInput = nativeFocusPart(Ark.HiddenInput, 'input')

type CheckboxProps = {
  label: string
  value?: string
  checked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
  readOnly?: boolean
  invalid?: boolean
  class?: string
}

function useCheckbox(props: Partial<checkbox.Props>): Accessor<checkbox.Api<PropTypes>> {
  const field = useFieldMachineProps('hiddenInput')
  const group = useCheckboxGroupContext()
  const service = useKitService(checkbox.machine, () => {
    const item = group?.().getItemProps({value: props.value})
    return {
      ...field(),
      ...item,
      ...props,
      onCheckedChange: (details: checkbox.CheckedChangeDetails) => {
        changed('checked', details.checked)
        item?.onCheckedChange()
        props.onCheckedChange?.(details)
      },
    }
  })
  const api = createMemo(() => checkbox.connect(service, normalizeProps))
  const agent = createMemo(() => checkbox.connect(agentService(service), normalizeProps))
  const changed = useMachineAgent(() => service, {
    kind: 'checkbox',
    element: () => machineElement(service, api().getRootProps().id),
    named: () => machineElement(service, api().getHiddenInputProps().id),
    state: () => ({checked: api().checked, disabled: api().disabled === true}),
    actions: {
      setChecked: agentAction(z.tuple([z.boolean()]), (checked) => agent().setChecked(checked)),
      toggleChecked: agentAction(z.tuple([]), () => agent().toggleChecked()),
    },
  })
  return api
}

export function Checkbox(props: CheckboxProps): JSX.Element {
  const [local, machine] = splitProps(props, ['label', 'onCheckedChange', 'class'])
  const api = useCheckbox(
    mergeProps(machine, {
      onCheckedChange: (details: checkbox.CheckedChangeDetails) => local.onCheckedChange?.(details.checked === true),
    }),
  )
  return (
    <Ark.RootProvider value={api} class={`${ROOT}  ${local.class ?? ''}`}>
      <Ark.Control class={CONTROL}>
        <Ark.Indicator class={INDICATOR}>
          <Check class="size-3" stroke-width={3} aria-hidden="true" />
        </Ark.Indicator>
      </Ark.Control>
      <Ark.Label class={LABEL}>{local.label}</Ark.Label>
      <HiddenInput />
    </Ark.RootProvider>
  )
}

export const CheckboxPrimitive = Object.assign({}, Ark, {HiddenInput})
