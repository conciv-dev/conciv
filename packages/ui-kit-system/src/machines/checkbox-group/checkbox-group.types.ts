import type {Service} from '@zag-js/core'
import type {PropTypes} from '@zag-js/solid'

type ValueChangeDetails = {value: string[]}

type ElementIds = {root?: string | undefined; label?: string | undefined}

interface CheckboxGroupProps {
  id?: string | undefined
  ids?: ElementIds | undefined
  getRootNode?: (() => ShadowRoot | Document | Node) | undefined
  value?: string[] | undefined
  defaultValue?: string[] | undefined
  onValueChange?: ((details: ValueChangeDetails) => void) | undefined
  name?: string | undefined
  disabled?: boolean | undefined
  readOnly?: boolean | undefined
  invalid?: boolean | undefined
  maxSelectedValues?: number | undefined
}

type CheckboxGroupEvent = {type: 'VALUE.SET'; value: string[]}

interface CheckboxGroupSchema {
  props: CheckboxGroupProps
  context: {value: string[]}
  computed: {interactive: boolean; atMax: boolean}
  state: 'ready'
  event: CheckboxGroupEvent
  action: string
  effect: string
  guard: string
}

type CheckboxGroupService = Service<CheckboxGroupSchema>

type CheckboxGroupItem = {value: string; element: HTMLElement; disabled: boolean}

type ItemProps = {
  checked: boolean | undefined
  onCheckedChange: () => void
  name: string | undefined
  disabled: boolean
  readOnly: boolean | undefined
  invalid: boolean
}

interface CheckboxGroupApi<T extends PropTypes = PropTypes> {
  value: string[]
  name: string | undefined
  disabled: boolean | undefined
  readOnly: boolean | undefined
  invalid: boolean | undefined
  isChecked: (value: string | undefined) => boolean
  setValue: (value: string[]) => void
  addValue: (value: string) => void
  removeValue: (value: string) => void
  toggleValue: (value: string) => void
  setAll: (checked: boolean) => void
  items: () => CheckboxGroupItem[]
  getItemProps: (props: {value: string | undefined}) => ItemProps
  getRootProps: () => T['element']
}

export type {
  CheckboxGroupApi,
  CheckboxGroupEvent,
  CheckboxGroupItem,
  CheckboxGroupProps,
  CheckboxGroupSchema,
  CheckboxGroupService,
  ValueChangeDetails,
}
