import {createMemo} from 'solid-js'
import type {Editor} from '@tiptap/core'
import {useMachine} from '@conciv/ui-kit-system/agent'
import * as editor from './editor.js'

type EditorAgentProps = {
  readonly defaultValue?: string | undefined
  readonly getEditor: () => Editor | undefined
  readonly onSubmit?: () => unknown
}

function sameAttributes(previous: Record<string, string>, next: Record<string, string>): boolean {
  const keys = Object.keys(next)
  return keys.length === Object.keys(previous).length && keys.every((key) => previous[key] === next[key])
}

function useEditorAgent({props}: {props: EditorAgentProps}) {
  const service = useMachine({machine: editor, props, agent: {actions: ['setValue', 'clear', 'submit']}})
  const api = createMemo(() => editor.connect(service))
  const rootProps = createMemo(() => api().getRootProps(), undefined, {equals: sameAttributes})
  return {api, rootProps}
}

export {useEditorAgent}
