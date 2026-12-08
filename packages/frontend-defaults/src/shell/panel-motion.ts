import {createMemo, createResource, onCleanup, type Accessor} from 'solid-js'
import {createEventSignal} from '@solid-primitives/event-listener'
import {prefersReducedMotion} from '@conciv/ui-kit-system'
import {usePluginAttachment} from '../runtime/plugin/attachment.js'
import {REVEAL_EVENT} from '../lib/morph.js'

const MOTION_STARTS = ['transitionrun', REVEAL_EVENT]

type PanelMotionInput = {open: Accessor<boolean>; panel: Accessor<HTMLElement | undefined>}
type Settling = {open: boolean; element: HTMLElement | undefined; reduced: boolean; started: Event | undefined}

async function animationsSettle(element: HTMLElement): Promise<void> {
  await new Promise((frame) => requestAnimationFrame(frame))
  for (let running = element.getAnimations(); running.length > 0; running = element.getAnimations())
    await Promise.allSettled(running.map((animation) => animation.finished))
}

function settleTo(settling: Settling, rested: boolean | undefined): boolean | Promise<boolean> {
  const {open, element, reduced} = settling
  if (reduced || element === undefined) return open
  if (open === rested && element.getAnimations().length === 0) return open
  return animationsSettle(element).then(() => open)
}

function createPanelMotion(input: PanelMotionInput): Accessor<boolean> {
  const {open, panel} = input
  const motionStart = createEventSignal(() => panel() ?? [], MOTION_STARTS)
  const started = createMemo((previous: Event | undefined) => {
    const event = motionStart()
    return event !== undefined && event.target === panel() ? event : previous
  })
  const [resting] = createResource(
    (): Settling => ({open: open(), element: panel(), reduced: prefersReducedMotion(), started: started()}),
    (settling, {value}) => settleTo(settling, value),
    {initialValue: false},
  )

  return () => panel() !== undefined && !prefersReducedMotion() && (open() !== resting.latest || resting.loading)
}

export function usePanelMotion(input: PanelMotionInput): void {
  onCleanup(usePluginAttachment().motion(createPanelMotion(input)))
}
