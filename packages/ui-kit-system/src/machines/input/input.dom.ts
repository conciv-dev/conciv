import type {Scope} from '@zag-js/core'

const getRootId = (scope: Scope) => scope.ids?.root ?? `input:${scope.id}`
const getRootEl = (scope: Scope) => scope.getById<HTMLInputElement | HTMLTextAreaElement>(getRootId(scope))

function writeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (setter) {
    setter.call(el, value)
  } else {
    el.value = value
  }
  el.dispatchEvent(new Event('input', {bubbles: true, composed: true}))
}

export {getRootEl, getRootId, writeValue}
