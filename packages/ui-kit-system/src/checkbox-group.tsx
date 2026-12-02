import {createMemo, For, splitProps, type JSX} from 'solid-js'
import {Checkbox as Ark} from '@ark-ui/solid/checkbox'
import {normalizeProps} from '@zag-js/solid'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {Checkbox} from './checkbox.js'
import * as checkboxGroup from './machines/checkbox-group/checkbox-group.js'

const ROOT = 'flex flex-wrap gap-x-6 gap-y-0.5 min-w-0'

type CheckboxGroupProps = {
  options: {value: string; label: string; disabled?: boolean}[]
  value: string[]
  onValueChange?: (value: string[], change: ChangeDetails) => void
  disabled?: boolean
  readOnly?: boolean
  invalid?: boolean
  class?: string
}

export function CheckboxGroup(props: CheckboxGroupProps): JSX.Element {
  const [local] = splitProps(props, ['options', 'value', 'onValueChange', 'disabled', 'readOnly', 'invalid', 'class'])
  const service = useMachine({
    machine: checkboxGroup,
    props: {
      get value() {
        return local.value
      },
      onValueChange: (details: {value: string[]}, change: ChangeDetails) =>
        local.onValueChange?.(details.value, change),
      get disabled() {
        return local.disabled
      },
      get readOnly() {
        return local.readOnly
      },
      get invalid() {
        return local.invalid
      },
    },
    agent: {actions: ['setValue', 'setAll'], closed: true, items: (api) => api.items()},
  })
  const api = createMemo(() => checkboxGroup.connect(service, normalizeProps))
  const group = createMemo(() => ({
    isChecked: (value: string | undefined) => api().isChecked(value),
    value: () => api().value,
    name: api().name,
    disabled: !!api().disabled,
    readOnly: api().readOnly,
    invalid: !!api().invalid,
    setValue: (next: string[] | ((previous: string[]) => string[])) =>
      api().setValue(typeof next === 'function' ? next(api().value) : next),
    addValue: (value: string) => api().addValue(value),
    toggleValue: (value: string) => api().toggleValue(value),
    getItemProps: (item: {value?: string | undefined}) => api().getItemProps({value: item.value}),
  }))
  return (
    <Ark.GroupProvider value={group} class={`${ROOT}  ${local.class ?? ''}`} {...api().getRootProps()}>
      <For each={local.options}>
        {(option) => <Checkbox label={option.label} value={option.value} disabled={option.disabled} />}
      </For>
    </Ark.GroupProvider>
  )
}
