import type {ChangeSource} from '../agent/modality.js'

const pointerSources: readonly ChangeSource[] = ['mouse', 'touch', 'pen']

function clickSource(event: MouseEvent): ChangeSource {
  const pointerType = event instanceof PointerEvent ? event.pointerType : ''
  const pointer = pointerSources.find((source) => source === pointerType)
  if (pointer) {
    return pointer
  }
  return event.detail === 0 ? 'keyboard' : 'mouse'
}

export {clickSource}
