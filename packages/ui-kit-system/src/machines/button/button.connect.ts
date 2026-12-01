import type {normalizeProps} from '@zag-js/solid'
import {clickSource} from '../click-source.js'
import {dataAttr} from '../data-attr.js'
import {runAction} from '../run-action.js'
import {parts} from './button.anatomy.js'
import * as dom from './button.dom.js'
import type {ButtonApi, ButtonClickEvent, ButtonService} from './button.types.js'

function connect(service: ButtonService, normalize: typeof normalizeProps): ButtonApi {
  const {context, prop, scope, send, computed} = service
  const disabled = computed('isDisabled')
  const pending = context.get('pending')
  const focusable = !!prop('focusableWhenDisabled')

  function press(event: ButtonClickEvent) {
    if (computed('isDisabled') || context.get('pending')) {
      event.preventDefault()
      return
    }
    const source = context.get('pressSource') ?? clickSource(event)
    send({type: 'ERROR.SET', error: undefined})
    runAction((details) => prop('action')?.(event, details), source, {
      pending: (next) => send({type: 'PENDING.SET', pending: next}),
      done: () => {},
      failed: (error) => send({type: 'ERROR.SET', error}),
    })
  }

  return {
    disabled,
    pending,
    error: context.get('error'),
    press() {
      send({type: 'PRESS'})
    },
    getRootProps() {
      const props = normalize.button({
        ...parts.root.attrs,
        id: dom.getRootId(scope),
        dir: prop('dir'),
        disabled: disabled && !focusable,
        'aria-disabled': (disabled && focusable) || (pending && !disabled) ? 'true' : undefined,
        'aria-busy': pending ? 'true' : undefined,
        'data-disabled': dataAttr(disabled),
        'data-pending': dataAttr(pending),
      })
      return {...props, type: prop('type'), onClick: press}
    },
  }
}

export {connect}
