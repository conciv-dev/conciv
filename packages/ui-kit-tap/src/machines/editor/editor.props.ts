import type {EditorProps} from './editor.types.js'

const props: (keyof EditorProps)[] = [
  'defaultValue',
  'dir',
  'getEditor',
  'getRootNode',
  'id',
  'ids',
  'onSubmit',
  'onValueChange',
  'value',
]

export {props}
