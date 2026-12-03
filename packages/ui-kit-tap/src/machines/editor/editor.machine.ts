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
      pending: bindable(() => ({defaultValue: false})),
      error: bindable<unknown>(() => ({defaultValue: undefined})),
    }
  },
  refs() {
    return {writing: false}
  },
  on: {
    'VALUE.SET': {actions: ['writeEditor', 'setValue', 'clearError']},
    TYPED: {actions: ['setValue', 'clearError']},
    'SUBMIT.START': {actions: ['startSubmit']},
    'SUBMIT.END': {actions: ['endSubmit']},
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
      clearError({context}) {
        context.set('error', undefined)
      },
      startSubmit({context}) {
        context.set('pending', true)
        context.set('error', undefined)
      },
      endSubmit({context, event}) {
        context.set('pending', false)
        context.set('error', event.error)
      },
    },
  },
})

export {machine}
