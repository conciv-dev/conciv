import {ariaAttr, dataAttr} from '@zag-js/dom-query'
import type {normalizeProps} from '@zag-js/solid'
import {useAgentContext} from '../../agent/agent-context.js'
import {runAction} from '../run-action.js'
import {parts} from './button.anatomy.js'
import * as dom from './button.dom.js'
import type {ButtonApi, ButtonClickEvent, ButtonService} from './button.types.js'

function connect(service: ButtonService, normalize: typeof normalizeProps): ButtonApi {
  const {context, prop, scope, send, computed, state} = service
  const disabled = computed('isDisabled')
  const pending = state.matches('pending')
  const focusable = !!prop('focusableWhenDisabled')
  const modality = useAgentContext()?.modality

  function press(event: ButtonClickEvent) {
    if (computed('isDisabled') || state.matches('pending')) {
      event.preventDefault()
      return
    }
    const source = context.get('pressSource') ?? modality?.changeSource('action', event) ?? 'programmatic'
    send({type: 'ERROR.SET', error: undefined})
    runAction((details) => prop('action')?.(event, details), source, {
      pending: (next) => send({type: next ? 'PENDING.START' : 'PENDING.END'}),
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
        'aria-disabled': ariaAttr((disabled && focusable) || (pending && !disabled)),
        'aria-busy': ariaAttr(pending),
        'data-disabled': dataAttr(disabled),
        'data-pending': dataAttr(pending),
      })
      return {...props, type: prop('type'), onClick: press}
    },
    getAnchorProps() {
      return normalize.a({
        ...parts.root.attrs,
        id: dom.getRootId(scope),
        dir: prop('dir'),
        'aria-disabled': ariaAttr(disabled || pending),
        'aria-busy': ariaAttr(pending),
        'data-disabled': dataAttr(disabled),
        'data-pending': dataAttr(pending),
      })
    },
  }
}

export {connect}
