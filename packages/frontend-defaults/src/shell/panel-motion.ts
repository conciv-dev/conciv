import {createMemo, onCleanup, untrack, type Accessor} from 'solid-js'
import {createEventSignal} from '@solid-primitives/event-listener'
import {createMediaQuery} from '@internal/frontend-app-api/lib/media-query'
import {usePluginAttachment} from '../runtime/plugin/attachment.js'

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

const TRANSITION_EVENTS = ['transitionrun', 'transitionend', 'transitioncancel']

function createPanelMotion(open: Accessor<boolean>, panel: Accessor<HTMLElement | undefined>): Accessor<boolean> {
  const reduced = createMediaQuery(REDUCED_MOTION)
  const transition = createEventSignal(() => panel() ?? [], TRANSITION_EVENTS)
  const resting = createMemo((previous: boolean | undefined) => {
    if (reduced()) return open()
    const element = panel()
    if (element === undefined || transition()?.target !== element) return previous
    return element.getAnimations().length > 0 ? undefined : untrack(open)
  }, false)

  return () => panel() !== undefined && !reduced() && open() !== resting()
}

export function usePanelMotion(open: Accessor<boolean>, panel: Accessor<HTMLElement | undefined>): void {
  onCleanup(usePluginAttachment().motion(createPanelMotion(open, panel)))
}
