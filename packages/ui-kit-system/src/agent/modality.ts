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

// oxlint-disable-next-line conciv/no-module-state
let modality: 'keyboard' | 'pointer' = 'pointer'
// oxlint-disable-next-line conciv/no-module-state
const installed = new WeakSet<Document>()
// oxlint-disable-next-line conciv/no-module-state
let lastPointer: 'mouse' | 'touch' | 'pen' | 'virtual' = 'mouse'
// oxlint-disable-next-line conciv/no-module-state
let pointerPressed = false
const forgetPointerPress = () => (pointerPressed = false)
// oxlint-disable-next-line conciv/no-module-state
let keyTarget: Node | null = null
const forgetKeyTarget = () => (keyTarget = null)
// oxlint-disable-next-line conciv/no-module-state
const clickTargets = new WeakMap<Event, EventTarget | null>()
// oxlint-disable-next-line conciv/no-module-state
let cause: ChangeSource | undefined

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
  const modifierOnly = event.metaKey || event.ctrlKey || event.altKey || /^(Meta|Control|Alt|Shift)$/.test(event.key)
  if (event.key === 'Tab' || !modifierOnly) {
    modality = 'keyboard'
  }
}

function notePress(event: PointerEvent | TouchEvent) {
  modality = 'pointer'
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

function noteClick(event: MouseEvent) {
  clickTargets.set(event, composedTarget(event))
}

const eventDocument = (event: Event) => {
  const target = composedTarget(event)
  return isNode(target) ? target.ownerDocument : undefined
}

function install(document = globalThis.document) {
  if (!document || installed.has(document)) {
    return
  }
  installed.add(document)
  document.addEventListener('keydown', noteKeydown, true)
  document.addEventListener('keyup', noteKey, true)
  document.addEventListener('pointerdown', notePress, true)
  document.addEventListener('touchstart', notePress, {capture: true, passive: true})
  document.addEventListener('click', noteClick, true)
}

function trackInput(document?: Document) {
  queueMicrotask(() => install(document))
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
  install(event && (eventDocument(event) ?? undefined))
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

function inputSource(document?: Document) {
  trackInput(document)
  return changeSource
}

export {changeSource, inputSource, resolveSource, withSource, type ChangeSource}
