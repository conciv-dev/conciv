import {isDocument, resolveView} from '../realm.js'

type ChangeSource = 'mouse' | 'touch' | 'pen' | 'keyboard' | 'virtual' | 'programmatic' | 'agent'

const programmaticReasons: readonly string[] = [
  'image-load',
  'image-error',
  'imperative',
  'item-removed',
  'unmount',
  'reset',
  'restore',
  'timeout',
  'resize',
  'page-hide',
]

const trusted = (event: Event) => event.isTrusted

const isPointerEvent = (event: Event): event is PointerEvent => 'pointerType' in event

const isMouseEvent = (event: Event): event is MouseEvent => 'button' in event

const isNode = (target: EventTarget | null | undefined): target is Node =>
  target !== null && target !== undefined && 'nodeType' in target

const composedTarget = (event: Event) => event.composedPath()[0] ?? event.target

function createModality({root}: {root: Document | ShadowRoot}) {
  const document = isDocument(root) ? root : root.ownerDocument
  const window = resolveView(document)
  let modality: 'keyboard' | 'pointer' = 'pointer'
  let installed = false
  let scheduled = false
  let restoring = false
  let moving = false
  let windowLeft = false
  let lastPointer: 'mouse' | 'touch' | 'pen' | 'virtual' = 'mouse'
  let pointerPressed = false
  const forgetPointerPress = () => (pointerPressed = false)
  let keyTarget: Node | null = null
  const forgetKeyTarget = () => (keyTarget = null)
  let cause: ChangeSource | undefined
  const clickTargets = new WeakMap<Event, EventTarget | null>()
  const noteClick = (event: MouseEvent) => clickTargets.set(event, composedTarget(event))
  let disposed = false

  function noteKey(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return
    }
    const target = composedTarget(event)
    keyTarget = isNode(target) ? target : null
    setTimeout(forgetKeyTarget)
  }

  function noteKeydown(event: KeyboardEvent) {
    noteKey(event)
    windowLeft = false
    const modifierOnly = event.metaKey || event.ctrlKey || event.altKey || /^(Meta|Control|Alt|Shift)$/.test(event.key)
    if (event.key === 'Tab' || !modifierOnly) {
      modality = 'keyboard'
    }
  }

  function notePress(event: PointerEvent | TouchEvent) {
    modality = 'pointer'
    windowLeft = false
    if (!isPointerEvent(event)) {
      if (!pointerPressed) {
        lastPointer = 'touch'
      }
      return
    }
    pointerPressed = true
    setTimeout(forgetPointerPress)
    const type = event.pointerType
    lastPointer = isSyntheticPointer(event) ? 'virtual' : type === 'touch' || type === 'pen' ? type : 'mouse'
  }

  function noteBlur(event: FocusEvent) {
    if (event.target === window) {
      windowLeft = true
    }
  }

  function install() {
    if (installed || disposed) {
      return
    }
    installed = true
    document.addEventListener('keydown', noteKeydown, true)
    document.addEventListener('keyup', noteKey, true)
    document.addEventListener('pointerdown', notePress, true)
    document.addEventListener('touchstart', notePress, {capture: true, passive: true})
    document.addEventListener('click', noteClick, true)
    window.addEventListener('blur', noteBlur)
  }

  function trackInput() {
    if (installed || scheduled) {
      return
    }
    scheduled = true
    queueMicrotask(install)
  }

  function isSyntheticPointer(event: PointerEvent) {
    if (event.type === 'pointermove') {
      return false
    }
    if (event.width === 0 && event.height === 0 && event.pressure === 0) {
      return true
    }
    return (
      event.pointerType === 'mouse' &&
      event.width === 1 &&
      event.height === 1 &&
      event.pressure === 0 &&
      event.detail === 0
    )
  }

  function clickSource(event: MouseEvent) {
    if (event.detail > 0) {
      return lastPointer
    }
    const target = clickTargets.get(event) ?? composedTarget(event)
    const fromKey = !!keyTarget && isNode(target) && keyTarget.contains(target)
    return fromKey ? 'keyboard' : 'virtual'
  }

  const currentSource = () => (modality === 'keyboard' ? 'keyboard' : lastPointer)

  function sourceOf(event?: Event): ChangeSource {
    install()
    if (!event) {
      return currentSource()
    }
    if (!trusted(event)) {
      return 'programmatic'
    }
    if (event.type.startsWith('key')) {
      return 'keyboard'
    }
    if (event.type.startsWith('touch')) {
      return 'touch'
    }
    if (event.type === 'click' && isMouseEvent(event)) {
      return clickSource(event)
    }
    const pointerType = isPointerEvent(event) ? event.pointerType : undefined
    if (isPointerEvent(event) && (pointerType === 'mouse' || pointerType === 'touch' || pointerType === 'pen')) {
      return isSyntheticPointer(event) ? 'virtual' : pointerType
    }
    if (isMouseEvent(event)) {
      return lastPointer
    }
    return currentSource()
  }

  function isFocusFromKeyboard() {
    install()
    return modality === 'keyboard' && !restoring && !moving && !windowLeft
  }

  function restoreFocus(el: HTMLElement) {
    install()
    restoring = true
    try {
      el.focus({preventScroll: true})
    } finally {
      restoring = false
    }
  }

  function moveFocus(el: HTMLElement) {
    install()
    moving = true
    try {
      el.focus({preventScroll: true})
    } finally {
      moving = false
    }
  }

  const modalityOf = (opener: string) => (opener === 'pointer' || opener === 'touch' ? 'pointer' : 'keyboard')

  function trackModality(
    el: HTMLElement,
    initial: 'keyboard' | 'pointer',
    keys: () => (HTMLElement | undefined)[] = () => [],
  ) {
    let current = initial
    let last: {x: number; y: number} | undefined
    const write = (next: 'keyboard' | 'pointer') => {
      current = next
      if (el.getAttribute('data-modality') !== next) {
        el.setAttribute('data-modality', next)
      }
    }
    write(initial)
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || /^(Meta|Control|Alt|Shift)$/.test(event.key)) {
        return
      }
      write('keyboard')
    }
    const onDown = () => write('pointer')
    const onMove = (event: PointerEvent) => {
      const point = {x: event.clientX, y: event.clientY}
      const moved = last && Math.hypot(point.x - last.x, point.y - last.y) > 2
      last = point
      if (moved && current !== 'pointer') {
        write('pointer')
      }
    }
    const targets = [el, ...keys().filter((target): target is HTMLElement => !!target)]
    for (const target of targets) {
      target.addEventListener('keydown', onKey, true)
    }
    el.addEventListener('pointerdown', onDown, true)
    el.addEventListener('pointermove', onMove, true)
    return () => {
      for (const target of targets) {
        target.removeEventListener('keydown', onKey, true)
      }
      el.removeEventListener('pointerdown', onDown, true)
      el.removeEventListener('pointermove', onMove, true)
      el.removeAttribute('data-modality')
    }
  }

  function resolveSource(reason: string, eventSource?: () => ChangeSource) {
    if (cause === 'agent') {
      return cause
    }
    if (programmaticReasons.includes(reason)) {
      return 'programmatic'
    }
    if (eventSource) {
      const source = eventSource()
      return source === 'programmatic' && cause ? cause : source
    }
    return cause ?? 'programmatic'
  }

  function withSource<T>(source: ChangeSource | undefined, run: () => T) {
    const outer = cause
    cause = source
    try {
      return run()
    } finally {
      cause = outer
    }
  }

  const changeSource = (reason: string, event?: Event) => resolveSource(reason, event && (() => sourceOf(event)))

  function dispose() {
    disposed = true
    if (!installed) {
      return
    }
    installed = false
    document.removeEventListener('keydown', noteKeydown, true)
    document.removeEventListener('keyup', noteKey, true)
    document.removeEventListener('pointerdown', notePress, true)
    document.removeEventListener('touchstart', notePress, {capture: true})
    document.removeEventListener('click', noteClick, true)
    window.removeEventListener('blur', noteBlur)
  }

  trackInput()

  return {
    changeSource,
    dispose,
    isFocusFromKeyboard,
    modalityOf,
    moveFocus,
    resolveSource,
    restoreFocus,
    sourceOf,
    trackInput,
    trackModality,
    withSource,
  }
}

type Modality = ReturnType<typeof createModality>

export {createModality, type ChangeSource, type Modality}
