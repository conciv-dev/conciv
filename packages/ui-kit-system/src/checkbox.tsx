import {mergeProps, splitProps, type JSX} from 'solid-js'
import {
  Checkbox as Ark,
  useCheckboxGroupContext,
  type CheckboxCheckedChangeDetails,
  type CheckboxRootProps,
} from '@ark-ui/solid/checkbox'
import * as checkbox from '@zag-js/checkbox'
import Check from 'lucide-solid/icons/check'
import {defineAgent, useAgent, type ChangeDetails} from './agent/define-agent.js'
import {nativeFocusPart} from './native-focus.js'

const ROOT =
  'inline-flex items-center gap-2 min-h-8 cursor-pointer select-none font-chat data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed data-[readonly]:cursor-default'
const CONTROL =
  'grid place-items-center shrink-0 size-4 rounded-[0.25rem] [border:1px_solid_var(--chat-line-2)] text-chat-on-accent trans-cbb data-[state=checked]:bg-chat-accent data-[state=checked]:border-chat-accent data-[invalid]:border-chat-danger data-[focus-visible]:[outline:0.125rem_solid_var(--chat-accent)] data-[focus-visible]:[outline-offset:0.125rem]'
const INDICATOR = 'size-3 data-[state=checked]:anim-presence-in'
const LABEL = 'text-[0.8125rem] text-chat-text'

const HiddenInput = nativeFocusPart(Ark.HiddenInput, 'input')

const agent = defineAgent({
  name: 'checkbox',
  anatomy: checkbox.anatomy,
  machine: checkbox.machine,
  connect: checkbox.connect,
  actions: ['setChecked'],
  controlled: ['checked'],
  props: checkbox.props,
  fieldIds: (ids) => ({label: ids.label, hiddenInput: ids.control}),
})

type RootProps = Omit<CheckboxRootProps, 'onCheckedChange'> & {
  onCheckedChange?: (details: CheckboxCheckedChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly getRootNode?: never}) {
  const group = useCheckboxGroupContext()
  const [machine, rest] = splitProps(props, checkbox.props)
  const item = () => group?.().getItemProps({value: machine.value})
  const fromGroup = {
    get checked() {
      return item()?.checked
    },
    get name() {
      return item()?.name
    },
    get disabled() {
      return item()?.disabled
    },
    get readOnly() {
      return item()?.readOnly
    },
    get invalid() {
      return item()?.invalid
    },
  }
  const toggle = {
    onCheckedChange: (details: CheckboxCheckedChangeDetails, change: ChangeDetails) => {
      item()?.onCheckedChange()
      machine.onCheckedChange?.(details, change)
    },
  }
  const machineProps = mergeProps(fromGroup, machine, toggle)
  const {api} = useAgent({agent, props: machineProps})
  return <Ark.RootProvider value={api} {...rest} />
}

type CheckboxProps = {
  label: string
  value?: string
  checked?: boolean
  onCheckedChange?: (checked: boolean, change: ChangeDetails) => void
  disabled?: boolean
  readOnly?: boolean
  invalid?: boolean
  class?: string
}

export function Checkbox(props: CheckboxProps): JSX.Element {
  const [local, rest] = splitProps(props, ['label', 'onCheckedChange', 'class'])
  return (
    <Root
      {...rest}
      class={`${ROOT}  ${local.class ?? ''}`}
      onCheckedChange={(details, change) => local.onCheckedChange?.(details.checked === true, change)}
    >
      <Ark.Control class={CONTROL}>
        <Ark.Indicator class={INDICATOR}>
          <Check class="size-3" stroke-width={3} aria-hidden="true" />
        </Ark.Indicator>
      </Ark.Control>
      <Ark.Label class={LABEL}>{local.label}</Ark.Label>
      <HiddenInput />
    </Root>
  )
}

export const CheckboxPrimitive = {...Ark, Root, HiddenInput}
