import type {Service} from '@zag-js/core'
import type {PropTypes} from '@zag-js/solid'

type ValueChangeDetails = {value: string[]}

type ElementIds = {root?: string | undefined}

type CheckboxGroupItem = {value: string; element: HTMLElement | undefined; disabled: boolean}

interface CheckboxGroupProps {
  id?: string | undefined
  ids?: ElementIds | undefined
  dir?: 'ltr' | 'rtl' | undefined
  getRootNode?: (() => ShadowRoot | Document | Node) | undefined
  value?: string[] | undefined
  defaultValue?: string[] | undefined
  onValueChange?: ((details: ValueChangeDetails) => void) | undefined
  allValues?: string[] | undefined
  disabled?: boolean | undefined
  readOnly?: boolean | undefined
  invalid?: boolean | undefined
  name?: string | undefined
}

type CheckboxGroupEvent =
  | {type: 'VALUE.SET'; value: string[]}
  | {type: 'CHILD.SET'; value: string; checked: boolean}
  | {type: 'ALL.SET'; checked: boolean}

interface CheckboxGroupSchema {
  props: CheckboxGroupProps
  context: {value: string[]}
  computed: {isDisabled: boolean; isInteractive: boolean}
  state: 'ready'
  event: CheckboxGroupEvent
  action: string
  effect: string
  guard: string
}

type CheckboxGroupService = Service<CheckboxGroupSchema>

type CheckboxGroupItemProps = {
  checked: boolean
  onCheckedChange(): void
  name: string | undefined
  disabled: boolean
  readOnly: boolean
  invalid: boolean
}

interface CheckboxGroupApi<T extends PropTypes = PropTypes> {
  value: string[]
  getValue: () => string[]
  setValue: (value: string[]) => void
  focus: () => void
  name: string | undefined
  disabled: boolean
  readOnly: boolean
  invalid: boolean
  checked: (value: string) => boolean
  setChild: (value: string, checked: boolean) => void
  setAll: (checked: boolean) => void
  internal: {items: () => CheckboxGroupItem[]}
  getItemProps: (value: string) => CheckboxGroupItemProps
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
