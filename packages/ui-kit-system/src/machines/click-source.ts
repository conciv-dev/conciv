import {isKeyboardClick, isVirtualClick} from '@zag-js/dom-query'
import type {ChangeSource} from '../agent/modality.js'

const pointerSources: readonly ChangeSource[] = ['mouse', 'touch', 'pen']

function clickSource(event: MouseEvent): ChangeSource {
  if (isKeyboardClick(event)) {
    return 'keyboard'
  }
  if (isVirtualClick(event)) {
    return 'virtual'
  }
  const pointerType = event instanceof PointerEvent ? event.pointerType : ''
  const pointer = pointerSources.find((source) => source === pointerType)
  if (pointer) {
    return pointer
  }
  return 'mouse'
}

export {clickSource}
