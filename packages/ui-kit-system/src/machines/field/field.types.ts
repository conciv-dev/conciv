import type {Service} from '@zag-js/core'
import type {PropTypes} from '@zag-js/solid'

type ElementIds = {root?: string | undefined; errorText?: string | undefined}

interface FieldProps {
  id?: string | undefined
  ids?: ElementIds | undefined
  dir?: 'ltr' | 'rtl' | undefined
  getRootNode?: (() => ShadowRoot | Document | Node) | undefined
  errors?: string[] | undefined
  invalid?: boolean | undefined
  disabled?: boolean | undefined
  readOnly?: boolean | undefined
  required?: boolean | undefined
}

interface FieldSchema {
  props: FieldProps
  context: Record<string, never>
  state: 'ready'
  event: {type: 'NONE'}
  action: string
  effect: string
  guard: string
}

type FieldService = Service<FieldSchema>

interface FieldApi<T extends PropTypes = PropTypes> {
  errors: string[]
  getRootProps: () => T['element']
}

export type {FieldApi, FieldProps, FieldSchema, FieldService}
