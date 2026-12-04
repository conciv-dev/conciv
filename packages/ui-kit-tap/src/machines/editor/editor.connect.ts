import {parts} from './editor.anatomy.js'
import type {EditorApi, EditorService} from './editor.types.js'

function connect(service: EditorService): EditorApi {
  const {context, prop, refs, scope, send} = service
  const value = context.get('value')
  const filled = value !== ''
  const dir = prop('dir')

  return {
    value,
    filled,
    setValue(next) {
      send({type: 'VALUE.SET', value: next})
    },
    clear() {
      send({type: 'VALUE.SET', value: ''})
    },
    pending: context.get('pending'),
    error: context.get('error'),
    submit() {
      const result = prop('onSubmit')?.()
      if (!(result instanceof Promise)) return result
      send({type: 'SUBMIT.START'})
      result.then(
        () => send({type: 'SUBMIT.END'}),
        (error: unknown) => send({type: 'SUBMIT.END', error}),
      )
      return result
    },
    typed(next, event) {
      if (refs.get('writing')) {
        return
      }
      send(event ? {type: 'TYPED', value: next, domEvent: event} : {type: 'TYPED', value: next})
    },
    getRootProps() {
      return {
        ...parts.root.attrs,
        id: scope.ids?.root ?? `editor:${scope.id}`,
        ...(dir ? {dir} : {}),
        ...(filled ? {'data-filled': ''} : {}),
      }
    },
  }
}

export {connect}
