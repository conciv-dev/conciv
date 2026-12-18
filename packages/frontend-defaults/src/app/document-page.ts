import {createMemo, createSignal} from 'solid-js'
import {createEventSignal} from '@solid-primitives/event-listener'
import {createMutationObserver} from '@solid-primitives/mutation-observer'
import type {HostPage} from './platform.js'

const HEAD_MUTATIONS = {childList: true, subtree: true, characterData: true}

export function documentPage(): HostPage {
  const [titles, retitled] = createSignal(0)
  createMutationObserver(document.head, HEAD_MUTATIONS, () => retitled((seen) => seen + 1))
  const windowFocus = createEventSignal(window, ['focus', 'blur'])
  const documentChanges = createEventSignal(document, ['focusin', 'focusout', 'visibilitychange'])
  const route = typeof navigation === 'undefined' ? undefined : createEventSignal(navigation, 'currententrychange')
  return createMemo(() => {
    void [windowFocus(), documentChanges(), route?.(), titles()]
    return {
      url: location.href,
      title: document.title,
      focused: document.hasFocus(),
      visible: document.visibilityState === 'visible',
    }
  })
}
