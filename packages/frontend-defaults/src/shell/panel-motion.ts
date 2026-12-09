import {createResource, onCleanup, type Accessor} from 'solid-js'
import {createEventSignal} from '@solid-primitives/event-listener'
import {prefersReducedMotion} from '@conciv/ui-kit-system'
import {usePluginAttachment} from '../runtime/plugin/attachment.js'

const TRANSITION_EVENTS = ['transitionrun', 'transitionend', 'transitioncancel']

type PanelMotionInput = {
  open: Accessor<boolean>
  panel: Accessor<HTMLElement | undefined>
  morphing: Accessor<boolean>
}
type Settling = {open: boolean; element: HTMLElement | undefined; reduced: boolean; transition: Event | undefined}

function endingAnimations(element: HTMLElement): Animation[] {
  return element
    .getAnimations({subtree: true})
    .filter(
      (animation) => animation.playState === 'running' && animation.effect?.getComputedTiming().endTime !== Infinity,
    )
}

async function animationsSettle(element: HTMLElement): Promise<void> {
  await new Promise((frame) => requestAnimationFrame(frame))
  for (let running = endingAnimations(element); running.length > 0; running = endingAnimations(element))
    await Promise.allSettled(running.map((animation) => animation.finished))
}

function createPanelMotion(input: PanelMotionInput): Accessor<boolean> {
  const {open, panel, morphing} = input
  const transition = createEventSignal(() => panel() ?? [], TRANSITION_EVENTS)
  const [resting] = createResource(
    (): Settling => ({open: open(), element: panel(), reduced: prefersReducedMotion(), transition: transition()}),
    (settling) =>
      settling.reduced || settling.element === undefined
        ? settling.open
        : animationsSettle(settling.element).then(() => settling.open),
    {initialValue: false},
  )

  return () => panel() !== undefined && !prefersReducedMotion() && (morphing() || open() !== resting.latest)
}

export function usePanelMotion(input: PanelMotionInput): void {
  onCleanup(usePluginAttachment().motion(createPanelMotion(input)))
}
