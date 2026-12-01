function ancestors(el: Element): HTMLElement[] {
  const chain: HTMLElement[] = []
  for (let node = el.parentElement; node; node = node.parentElement) {
    chain.push(node)
  }
  return chain
}

function disablesElement(fieldset: HTMLFieldSetElement, el: Element) {
  if (!fieldset.disabled) {
    return false
  }
  const legend = fieldset.querySelector(':scope > legend')
  return !legend?.contains(el)
}

function watchFieldsets(el: Element, onChange: (disabled: boolean) => void) {
  const state: {disabled: boolean | undefined; observer: MutationObserver | undefined; active: boolean} = {
    disabled: undefined,
    observer: undefined,
    active: true,
  }
  const observe = (chain: HTMLElement[], lastFieldset: HTMLFieldSetElement) => {
    state.observer ??= new MutationObserver(check)
    state.observer.disconnect()
    for (const node of chain.slice(0, chain.indexOf(lastFieldset) + 1)) {
      state.observer.observe(node, {childList: true, attributeFilter: ['disabled']})
    }
  }
  function check() {
    const chain = ancestors(el)
    const fieldsets = chain.filter((node) => node instanceof HTMLFieldSetElement)
    const now = fieldsets.some((fieldset) => disablesElement(fieldset, el))
    const lastFieldset = fieldsets.at(-1)
    if (lastFieldset && typeof MutationObserver !== 'undefined') {
      observe(chain, lastFieldset)
    } else {
      state.observer?.disconnect()
    }
    if (now !== state.disabled) {
      state.disabled = now
      onChange(now)
    }
  }
  const watch = () => {
    if (state.active) {
      check()
    }
  }
  if (el.isConnected) {
    watch()
  } else {
    queueMicrotask(watch)
  }
  return () => {
    state.active = false
    state.observer?.disconnect()
  }
}

export {watchFieldsets}
