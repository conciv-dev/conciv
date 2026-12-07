import {createMemo, onCleanup, untrack, type Accessor} from 'solid-js'
import {createEventSignal} from '@solid-primitives/event-listener'
import {prefersReducedMotion} from '@conciv/ui-kit-system'
import {usePluginAttachment} from '../runtime/plugin/attachment.js'

const TRANSITION_EVENTS = ['transitionrun', 'transitionend', 'transitioncancel']

type PanelMotionInput = {open: Accessor<boolean>; panel: Accessor<HTMLElement | undefined>; still: Accessor<boolean>}

function createPanelMotion(input: PanelMotionInput): Accessor<boolean> {
  const {open, panel, still} = input
  const transition = createEventSignal(() => panel() ?? [], TRANSITION_EVENTS)
  const resting = createMemo((previous: boolean | undefined) => {
    if (prefersReducedMotion() || still()) return open()
    const element = panel()
    if (element === undefined || transition()?.target !== element) return previous
    return element.getAnimations().length > 0 ? undefined : untrack(open)
  }, false)

  return () => panel() !== undefined && !prefersReducedMotion() && open() !== resting()
}

export function usePanelMotion(input: PanelMotionInput): void {
  onCleanup(usePluginAttachment().motion(createPanelMotion(input)))
}
