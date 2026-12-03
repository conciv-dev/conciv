import type {FieldProps} from './field.types.js'

const props: (keyof FieldProps)[] = [
  'dir',
  'disabled',
  'errors',
  'getRootNode',
  'id',
  'ids',
  'invalid',
  'readOnly',
  'required',
]

export {props}
