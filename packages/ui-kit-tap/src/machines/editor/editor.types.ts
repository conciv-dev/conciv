import type {Editor} from '@tiptap/core'
import type {Service} from '@zag-js/core'

type ValueChangeDetails = {value: string}

type ElementIds = {root?: string | undefined}

interface EditorProps {
  id?: string | undefined
  ids?: ElementIds | undefined
  dir?: 'ltr' | 'rtl' | undefined
  getRootNode?: (() => ShadowRoot | Document | Node) | undefined
  value?: string | undefined
  defaultValue?: string | undefined
  onValueChange?: ((details: ValueChangeDetails) => void) | undefined
  getEditor?: (() => Editor | undefined) | undefined
  onSubmit?: (() => unknown) | undefined
}

type EditorEvent =
  | {type: 'VALUE.SET'; value: string}
  | {type: 'TYPED'; value: string; domEvent?: Event}
  | {type: 'SUBMIT.START'}
  | {type: 'SUBMIT.END'; error?: unknown}

interface EditorSchema {
  props: EditorProps
  context: {value: string; pending: boolean; error: unknown}
  refs: {writing: boolean}
  state: 'ready'
  event: EditorEvent
  action: string
  effect: string
  guard: string
}

type EditorService = Service<EditorSchema>

interface EditorApi {
  value: string
  filled: boolean
  setValue: (value: string) => void
  clear: () => void
  submit: () => unknown
  pending: boolean
  error: unknown
  typed: (value: string, event?: Event) => void
  getRootProps: () => Record<string, string>
}

export type {EditorApi, EditorEvent, EditorProps, EditorSchema, EditorService}
