import type {Scope} from '@zag-js/core'
import {getWindow, markAsInternalChangeEvent} from '@zag-js/dom-query'

const getRootId = (scope: Scope) => scope.ids?.root ?? `input:${scope.id}`
const getRootEl = (scope: Scope) => scope.getById<HTMLInputElement | HTMLTextAreaElement>(getRootId(scope))

function writeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const win = getWindow(el)
  const prototype =
    el instanceof win.HTMLTextAreaElement ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (setter) {
    setter.call(el, value)
  } else {
    el.value = value
  }
  el.dispatchEvent(markAsInternalChangeEvent(new win.Event('input', {bubbles: true, composed: true})))
}

export {getRootEl, getRootId, writeValue}
