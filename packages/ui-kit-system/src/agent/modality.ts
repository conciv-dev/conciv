type ChangeSource = 'mouse' | 'touch' | 'pen' | 'keyboard' | 'virtual' | 'programmatic' | 'agent'

type PointerKind = 'mouse' | 'touch' | 'pen' | 'virtual'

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

function resolveSource({
  reason,
  eventSource,
  cause,
}: {
  reason: string
  eventSource?: () => ChangeSource
  cause?: ChangeSource
}): ChangeSource {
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

const isPointerEvent = (event: Event): event is PointerEvent => 'pointerType' in event

const isMouseEvent = (event: Event): event is MouseEvent => 'button' in event

function createModality({root}: {root: Document | ShadowRoot}) {
  const document = root instanceof Document ? root : root.ownerDocument
  let modality: 'keyboard' | 'pointer' = 'pointer'
  let installed = false
  let scheduled = false
  let disposed = false
  let lastPointer: PointerKind = 'mouse'
  let pointerPressed = false
  let keyTarget: Node | null = null
  const forgetPointerPress = () => {
    pointerPressed = false
  }
  const forgetKeyTarget = () => {
    keyTarget = null
  }

  function noteKey(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return
    }
    keyTarget = event.target instanceof Node ? event.target : null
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

  function install() {
    if (installed || disposed) {
      return
    }
    installed = true
    document.addEventListener('keydown', noteKeydown, true)
    document.addEventListener('keyup', noteKey, true)
    document.addEventListener('pointerdown', notePress, true)
    document.addEventListener('touchstart', notePress, {capture: true, passive: true})
  }

  function trackInput() {
    if (installed || scheduled) {
      return
    }
    scheduled = true
    queueMicrotask(install)
  }

  function clickSource(event: MouseEvent): ChangeSource {
    if (event.detail > 0) {
      return lastPointer
    }
    const fromKey = !!keyTarget && event.target instanceof Node && keyTarget.contains(event.target)
    return fromKey ? 'keyboard' : 'virtual'
  }

  const currentSource = (): ChangeSource => (modality === 'keyboard' ? 'keyboard' : lastPointer)

  function sourceOf(event?: Event): ChangeSource {
    install()
    if (!event) {
      return currentSource()
    }
    if (!event.isTrusted) {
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
    if (isPointerEvent(event)) {
      const pointerType = event.pointerType
      if (pointerType === 'mouse' || pointerType === 'touch' || pointerType === 'pen') {
        return isSyntheticPointer(event) ? 'virtual' : pointerType
      }
    }
    if (isMouseEvent(event)) {
      return lastPointer
    }
    return currentSource()
  }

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
  }

  trackInput()

  return {sourceOf, dispose}
}

export {createModality, resolveSource, type ChangeSource}
