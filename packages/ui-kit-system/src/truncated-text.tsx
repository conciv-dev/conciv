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

export type ClipCheck = {ref: (element: HTMLElement) => void; isClipped: () => boolean; measure: () => void}

const ROUNDING_SLACK = 1

export function TruncatedText(props: TruncatedTextProps): JSX.Element {
  const clip = createClipCheck()
  return (
    <Tooltip.Root disabled={!clip.isClipped()} positioning={{placement: props.side ?? 'top'}}>
      <Tooltip.Trigger
        asChild={(triggerProps) => (
          <span
            {...triggerProps()}
            ref={clip.ref}
            class={cx('truncate', props.class)}
            on:pointerover={clip.measure}
            onFocus={clip.measure}
          >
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
  const measured: {element?: HTMLElement} = {}
  return {
    ref: (element) => {
      measured.element = element
    },
    isClipped: () => clip.isClipped,
    measure: () => setClip('isClipped', measured.element !== undefined && isOverflowing(measured.element)),
  }
}

function isOverflowing(element: HTMLElement): boolean {
  return element.scrollWidth - element.clientWidth > ROUNDING_SLACK
}
