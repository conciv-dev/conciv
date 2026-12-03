import type {Service} from '@zag-js/core'
import type {PropTypes} from '@zag-js/solid'

type ValueChangeDetails = {value: string}

type ElementIds = {root?: string | undefined}

interface InputProps {
  id?: string | undefined
  ids?: ElementIds | undefined
  dir?: 'ltr' | 'rtl' | undefined
  getRootNode?: (() => ShadowRoot | Document | Node) | undefined
  value?: string | undefined
  defaultValue?: string | undefined
  onValueChange?: ((details: ValueChangeDetails) => void) | undefined
  disabled?: boolean | undefined
  readOnly?: boolean | undefined
  required?: boolean | undefined
}

type InputEvent =
  | {type: 'VALUE.SET'; value: string}
  | {type: 'TYPED'; value: string; composing: boolean}
  | {type: 'RESET'; value: string}

interface InputSchema {
  props: InputProps
  context: {value: string; writing: boolean}
  state: 'ready'
  event: InputEvent
  action: string
  effect: string
  guard: string
}

type InputService = Service<InputSchema>

interface InputApi<T extends PropTypes = PropTypes> {
  value: string
  filled: boolean
  setValue: (value: string) => void
  clear: () => void
  getInputProps: () => T['input']
  getTextareaProps: () => T['textarea']
}

export type {InputApi, InputEvent, InputProps, InputSchema, InputService, ValueChangeDetails}
