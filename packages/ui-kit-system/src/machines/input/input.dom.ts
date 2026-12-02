import type {Scope} from '@zag-js/core'
import {getWindow, isComposingEvent, markAsInternalChangeEvent} from '@zag-js/dom-query'

type TextControl = HTMLInputElement | HTMLTextAreaElement

type TypedEvent = {type: 'TYPED'; value: string; composing: boolean}

const getRootId = (scope: Scope) => scope.ids?.root ?? `input:${scope.id}`
const getRootEl = (scope: Scope) => scope.getById<TextControl>(getRootId(scope))

function writeValue(el: TextControl, value: string) {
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

const valueTransitions = {
  'VALUE.SET': {guard: 'canWrite', actions: ['writeElement', 'setValue', 'syncElement']},
  TYPED: {actions: ['setValue', 'revertElement']},
  RESET: {actions: ['setValue', 'syncElement']},
}

const refusesValue = (el: TextControl | null, value: string) => el?.type === 'file' && value !== ''

function writeControl({
  el,
  value,
  writing,
}: {
  el: TextControl | null
  value: string
  writing: (writing: boolean) => void
}) {
  if (!el || el.value === value) {
    return
  }
  writing(true)
  writeValue(el, value)
  writing(false)
}

function syncControl(el: TextControl | null, value: string) {
  if (el && el.value !== value) {
    el.value = value
  }
}

function revertControl({el, previous, composing}: {el: TextControl | null; previous: string; composing: boolean}) {
  if (!el || composing || el.value === previous) {
    return
  }
  const next = el.value
  const {selectionStart} = el
  el.value = previous
  if (selectionStart !== null) {
    const caret = Math.max(0, selectionStart - (next.length - previous.length))
    el.setSelectionRange(caret, caret)
  }
}

function typingProps({writing, send}: {writing: () => boolean; send: (event: TypedEvent) => void}) {
  const typed = (el: TextControl, composing: boolean) => {
    if (!writing()) {
      send({type: 'TYPED', value: el.value, composing})
    }
  }
  return {
    onInput: (event: {currentTarget: TextControl}) => typed(event.currentTarget, isComposingEvent(event)),
    onCompositionEnd: (event: {currentTarget: TextControl}) => typed(event.currentTarget, false),
  }
}

export {getRootEl, getRootId, refusesValue, revertControl, syncControl, typingProps, valueTransitions, writeControl}
