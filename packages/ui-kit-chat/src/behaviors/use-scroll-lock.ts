import {createRoot, getOwner, type Accessor} from 'solid-js'
import {makeTimer} from '@solid-primitives/timer'

const SCROLLABLE_OVERFLOW = ['auto', 'scroll']
const COLLAPSE_OPEN_DURATION = '--duration-collapse-open'

function findScrollableAncestor(element: HTMLElement): HTMLElement | null {
  let current: HTMLElement | null = element
  while (current) {
    if (SCROLLABLE_OVERFLOW.includes(getComputedStyle(current).overflowY)) return current
    current = current.parentElement
  }
  return null
}

export function useScrollLock(animatedElement: Accessor<HTMLElement | undefined>) {
  const owner = getOwner()
  let cleanup: (() => void) | null = null

  return () => {
    cleanup?.()
    cleanup = null

    const element = animatedElement()
    if (!element) return
    const scrollContainer = findScrollableAncestor(element)
    if (!scrollContainer) return

    const previousScrollbarWidth = scrollContainer.style.scrollbarWidth
    const computed = getComputedStyle(scrollContainer)
    const paddingProperty = computed.direction === 'rtl' ? 'paddingLeft' : 'paddingRight'
    const previousPadding = scrollContainer.style[paddingProperty]
    const scrollbarSize =
      scrollContainer.offsetWidth -
      scrollContainer.clientWidth -
      Number.parseFloat(computed.borderLeftWidth) -
      Number.parseFloat(computed.borderRightWidth)

    scrollContainer.style.scrollbarWidth = 'none'
    if (scrollbarSize > 0) {
      scrollContainer.style[paddingProperty] = `${Number.parseFloat(computed[paddingProperty]) + scrollbarSize}px`
    }

    const restoreStyles = () => {
      scrollContainer.style.scrollbarWidth = previousScrollbarWidth
      scrollContainer.style[paddingProperty] = previousPadding
    }

    createRoot((dispose) => {
      const clearTimer = makeTimer(
        () => {
          restoreStyles()
          cleanup = null
          dispose()
        },
        Number.parseFloat(computed.getPropertyValue(COLLAPSE_OPEN_DURATION)),
        setTimeout,
      )

      cleanup = () => {
        clearTimer()
        restoreStyles()
        dispose()
      }
    }, owner ?? undefined)
  }
}
