import type {HostPage} from './platform.js'
import {createMemo, createSignal} from 'solid-js'
import {createEventListener} from '@solid-primitives/event-listener'
import {createMutationObserver} from '@solid-primitives/mutation-observer'

const HEAD_MUTATIONS = {childList: true, subtree: true, characterData: true}

export function documentPage(): HostPage {
  const [changes, changed] = createSignal(0)
  const noteChange = (): void => {
    changed((seen) => seen + 1)
  }
  createMutationObserver(document.head, HEAD_MUTATIONS, noteChange)
  createEventListener(window, ['focus', 'blur', 'popstate', 'hashchange'], noteChange)
  createEventListener(document, ['focusin', 'focusout', 'visibilitychange'], noteChange)
  if (typeof navigation !== 'undefined') createEventListener(navigation, 'currententrychange', noteChange)
  return createMemo(() => {
    void changes()
    return {
      url: location.href,
      title: document.title,
      focused: document.hasFocus(),
      visible: document.visibilityState === 'visible',
    }
  })
}
