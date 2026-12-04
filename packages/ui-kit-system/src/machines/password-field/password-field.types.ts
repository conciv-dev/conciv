import type {Service} from '@zag-js/core'
import type {PropTypes} from '@zag-js/solid'

type ValueChangeDetails = {value: string}

type VisibleChangeDetails = {visible: boolean}

type ElementIds = {input?: string | undefined}

type IntlTranslations = {visibilityTrigger?: ((visible: boolean) => string) | undefined}

interface PasswordFieldProps {
  id?: string | undefined
  ids?: ElementIds | undefined
  dir?: 'ltr' | 'rtl' | undefined
  getRootNode?: (() => ShadowRoot | Document | Node) | undefined
  value?: string | undefined
  defaultValue?: string | undefined
  onValueChange?: ((details: ValueChangeDetails) => void) | undefined
  visible?: boolean | undefined
  defaultVisible?: boolean | undefined
  onVisibleChange?: ((details: VisibleChangeDetails) => void) | undefined
  disabled?: boolean | undefined
  readOnly?: boolean | undefined
  invalid?: boolean | undefined
  required?: boolean | undefined
  translations?: IntlTranslations | undefined
  // oxlint-disable-next-line conciv/banned-vocabulary
  ignorePasswordManagers?: boolean | undefined
  autoComplete?: 'current-password' | 'new-password' | undefined
  name?: string | undefined
}

type PasswordFieldEvent =
  | {type: 'VALUE.SET'; value: string}
  | {type: 'TYPED'; value: string; composing: boolean}
  | {type: 'RESET'; value: string}
  | {type: 'VISIBILITY.SET'; value: boolean}
  | {type: 'TRIGGER.CLICK'; src: 'pointer' | 'keyboard'}
  | {type: 'HIDE'; src: 'form-submit' | 'reset'}

interface PasswordFieldSchema {
  props: PasswordFieldProps
  context: {value: string; visible: boolean; writing: boolean}
  state: 'ready'
  event: PasswordFieldEvent
  action: string
  effect: string
  guard: string
}

type PasswordFieldService = Service<PasswordFieldSchema>

interface PasswordFieldApi<T extends PropTypes = PropTypes> {
  value: string
  visible: boolean
  disabled: boolean
  invalid: boolean
  getValue: () => string
  setValue: (value: string) => void
  clear: () => void
  focus: () => void
  isVisible: () => boolean
  setVisible: (visible: boolean) => void
  toggleVisible: () => void
  getRootProps: () => T['element']
  getLabelProps: () => T['label']
  getInputProps: () => T['input']
  getVisibilityTriggerProps: () => T['button']
  getIndicatorProps: () => T['element']
  getControlProps: () => T['element']
}

export type {
  PasswordFieldApi,
  PasswordFieldEvent,
  PasswordFieldProps,
  PasswordFieldSchema,
  PasswordFieldService,
  ValueChangeDetails,
  VisibleChangeDetails,
}
