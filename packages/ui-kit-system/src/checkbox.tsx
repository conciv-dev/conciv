import {createMemo, mergeProps, splitProps, type JSX} from 'solid-js'
import {
  Checkbox as Ark,
  useCheckboxGroupContext,
  type CheckboxCheckedChangeDetails,
  type CheckboxRootProps,
} from '@ark-ui/solid/checkbox'
import * as checkbox from '@zag-js/checkbox'
import Check from 'lucide-solid/icons/check'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'

const ROOT =
  'inline-flex items-center gap-2 min-h-8 cursor-pointer select-none font-chat data-disabled:opacity-50 data-disabled:cursor-not-allowed data-readonly:cursor-default'
const CONTROL =
  'grid place-items-center shrink-0 size-4 rounded-sm border border-chat-line-2 text-chat-on-accent trans-cbb data-checked:bg-chat-accent data-checked:border-chat-accent data-invalid:border-chat-danger data-focus-visible:outline-focus data-focus-visible:outline-offset-2'
const INDICATOR = 'size-3 data-checked:anim-presence-in'
const LABEL = 'block text-cap-box text-chat-md text-chat-text'

const HiddenInput = nativeFocusPart(Ark.HiddenInput, 'input')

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
      machine.onCheckedChange?.(details, change)
      if (!change.canceled) {
        item()?.onCheckedChange()
      }
    },
  }
  const machineProps = mergeProps(fromGroup, machine, toggle)
  const service = useMachine({machine: checkbox, props: machineProps, agent: {actions: ['setChecked']}})
  const api = createMemo(() => checkbox.connect(service, service.normalize))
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
