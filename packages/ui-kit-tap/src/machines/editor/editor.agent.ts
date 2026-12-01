import {createMemo} from 'solid-js'
import type {Editor} from '@tiptap/core'
import {defineAgent, useAgent} from '@conciv/ui-kit-system/agent'
import {anatomy} from './editor.anatomy.js'
import {connect} from './editor.connect.js'
import {machine} from './editor.machine.js'
import {props as editorProps} from './editor.props.js'
import type {ValueChangeDetails} from './editor.types.js'

const editorAgent = defineAgent({
  name: 'editor',
  anatomy,
  machine,
  connect,
  actions: ['setValue', 'clear'],
  props: editorProps,
})

type EditorAgentProps = {
  readonly value?: string | undefined
  readonly onValueChange?: ((details: ValueChangeDetails) => void) | undefined
  readonly getEditor: () => Editor | undefined
}

function sameAttributes(previous: Record<string, string>, next: Record<string, string>): boolean {
  const keys = Object.keys(next)
  return keys.length === Object.keys(previous).length && keys.every((key) => previous[key] === next[key])
}

function useEditorAgent({props}: {props: EditorAgentProps}) {
  const {api} = useAgent({agent: editorAgent, props})
  const rootProps = createMemo(() => api().getRootProps(), undefined, {equals: sameAttributes})
  return {api, rootProps}
}

export {useEditorAgent}
