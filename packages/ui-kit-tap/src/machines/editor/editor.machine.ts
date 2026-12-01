import {createMachine} from '@zag-js/core'
import {buildDocument, projectDocument} from '../../lowering.js'
import type {EditorSchema} from './editor.types.js'

const machine = createMachine<EditorSchema>({
  props({props}) {
    return {defaultValue: '', ...props}
  },
  initialState() {
    return 'ready'
  },
  context({prop, bindable}) {
    return {
      value: bindable(() => ({
        defaultValue: prop('defaultValue') ?? '',
        value: prop('value'),
        onChange(value) {
          prop('onValueChange')?.({value})
        },
      })),
    }
  },
  refs() {
    return {writing: false}
  },
  on: {
    'VALUE.SET': {actions: ['writeEditor', 'setValue']},
    TYPED: {actions: ['setValue']},
  },
  states: {
    ready: {},
  },
  implementations: {
    actions: {
      writeEditor({event, prop, refs}) {
        const editor = prop('getEditor')?.()
        if (!editor || editor.isDestroyed || projectDocument(editor.state.doc) === event.value) {
          return
        }
        refs.set('writing', true)
        editor.commands.setContent(buildDocument(event.value))
        refs.set('writing', false)
      },
      setValue({context, event}) {
        context.set('value', event.value)
      },
    },
  },
})

export {machine}
