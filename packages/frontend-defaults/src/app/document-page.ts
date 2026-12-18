import type {HostPage} from './platform.js'

const WINDOW_EVENTS = ['focus', 'blur']

const DOCUMENT_EVENTS = ['focusin', 'focusout', 'visibilitychange']

const HEAD_MUTATIONS = {childList: true, subtree: true, characterData: true}

export function documentPage(): HostPage {
  return {
    read: () => ({
      url: location.href,
      title: document.title,
      focused: document.hasFocus(),
      visible: document.visibilityState === 'visible',
    }),
    watch: (notice, signal) => {
      WINDOW_EVENTS.forEach((type) => window.addEventListener(type, notice, {signal}))
      DOCUMENT_EVENTS.forEach((type) => document.addEventListener(type, notice, {signal}))
      if (typeof navigation !== 'undefined') navigation.addEventListener('currententrychange', notice, {signal})
      const titles = new MutationObserver(notice)
      titles.observe(document.head, HEAD_MUTATIONS)
      signal.addEventListener('abort', () => titles.disconnect(), {once: true})
    },
  }
}
