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
      writing: bindable(() => ({defaultValue: false})),
    }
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
      writeEditor({context, event, prop}) {
        const editor = prop('getEditor')?.()
        if (!editor || editor.isDestroyed || projectDocument(editor.state.doc) === event.value) {
          return
        }
        context.set('writing', true)
        editor.commands.setContent(buildDocument(event.value))
        context.set('writing', false)
      },
      setValue({context, event}) {
        context.set('value', event.value)
      },
    },
  },
})

export {machine}
