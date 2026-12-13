import {createEventListenerMap} from '@solid-primitives/event-listener'
import {createMutationObserver} from '@solid-primitives/mutation-observer'
import {cx} from 'class-variance-authority'
import type {JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import type {PlacementSide} from './motion.js'
import {Tooltip} from './tooltip.js'

export type TruncatedTextProps = {
  text: string
  class?: string
  side?: PlacementSide
  children?: JSX.Element
}

export type ClipCheck = {
  trigger: (element: HTMLElement) => void
  text: (element: HTMLElement) => void
  isClipped: () => boolean
}

const ROUNDING_SLACK = 1
const LABEL_CHANGES: MutationObserverInit = {characterData: true, childList: true, subtree: true}

export function TruncatedText(props: TruncatedTextProps): JSX.Element {
  const clip = createClipCheck()
  return (
    <Tooltip.Root disabled={!clip.isClipped()} positioning={{placement: props.side ?? 'top'}}>
      <Tooltip.Trigger
        asChild={(triggerProps) => (
          <span {...triggerProps()} ref={clip.trigger} class={cx('truncate', props.class)}>
            {props.children ?? props.text}
          </span>
        )}
      />
      <Tooltip.Content class="wrap-anywhere">{props.text}</Tooltip.Content>
    </Tooltip.Root>
  )
}

export function createClipCheck(): ClipCheck {
  const [clip, setClip] = createStore({isClipped: false})
  const measured: {text?: HTMLElement} = {}
  return {
    trigger: (element) => {
      const measure = () => setClip('isClipped', isOverflowing(measured.text ?? element))
      createEventListenerMap(element, {pointerover: measure, pointermove: measure, focus: measure})
      createMutationObserver(element, LABEL_CHANGES, measure)
    },
    text: (element) => {
      measured.text = element
    },
    isClipped: () => clip.isClipped,
  }
}

function isOverflowing(element: HTMLElement): boolean {
  return element.scrollWidth - element.clientWidth > ROUNDING_SLACK
}
