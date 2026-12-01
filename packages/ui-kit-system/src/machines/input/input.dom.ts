import type {Scope} from '@zag-js/core'
import {getWindow, markAsInternalChangeEvent, setElementValue} from '@zag-js/dom-query'

const getRootId = (scope: Scope) => scope.ids?.root ?? `input:${scope.id}`
const getRootEl = (scope: Scope) => scope.getById<HTMLInputElement | HTMLTextAreaElement>(getRootId(scope))

function writeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  setElementValue(el, value)
  const event = new (getWindow(el).Event)('input', {bubbles: true, composed: true})
  el.dispatchEvent(markAsInternalChangeEvent(event))
}

export {getRootEl, getRootId, writeValue}
