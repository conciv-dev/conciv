import {createMemo, onCleanup, type Accessor, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import {createEventListener} from '@solid-primitives/event-listener'
import {prefersReducedMotion} from '@conciv/ui-kit-system'
import {wheelPixels} from '../behaviors/wheel-reach.js'

const MIN_THUMB_PX = 24

const TRACK =
  'absolute top-[var(--thread-inset-block-start,0px)] bottom-0 end-0 w-3 z-raised opacity-0 pointer-events-none [transition:opacity_120ms_var(--ease-out)] motion-reduce:transition-none data-[shown]:opacity-100 data-[shown]:pointer-events-auto'

const THUMB =
  'absolute top-0 end-[3px] w-1.5 rounded-pill touch-none bg-hover trans-bg motion-reduce:transition-none hover:bg-active data-[dragging]:bg-active'

type Geometry = {content: number; view: number; track: number}

type Drag = {mode: 'idle'} | {mode: 'dragging'; pointerY: number; scrollTop: number}

export type ThreadScrollbarProps = {
  viewport: Accessor<HTMLElement | undefined>
  content: Accessor<HTMLElement | undefined>
}

export function ThreadScrollbar(props: ThreadScrollbarProps): JSX.Element {
  const [geometry, setGeometry] = createStore<Geometry>({content: 0, view: 0, track: 0})
  const [drag, setDrag] = createStore<Drag>({mode: 'idle'})
  let track: HTMLDivElement | undefined
  let thumb: HTMLDivElement | undefined

  const reach = createMemo(() => Math.max(0, geometry.content - geometry.view))
  const thumbHeight = createMemo(() => {
    if (geometry.content <= 0 || geometry.track <= 0) return 0
    return Math.min(geometry.track, Math.max(MIN_THUMB_PX, (geometry.view / geometry.content) * geometry.track))
  })
  const travel = createMemo(() => Math.max(0, geometry.track - thumbHeight()))
  const shown = createMemo(() => geometry.track > 0 && reach() > 1)
  const readProgress = (element: HTMLElement): number => (reach() <= 0 ? 0 : element.scrollTop / reach())

  let frame: number | undefined
  onCleanup(() => {
    if (frame !== undefined) cancelAnimationFrame(frame)
  })
  const paint = (): void => {
    frame = undefined
    const element = props.viewport()
    if (!element || !thumb) return
    thumb.style.translate = `0 ${readProgress(element) * travel()}px`
  }
  const schedulePaint = (): void => {
    if (frame !== undefined) return
    frame = requestAnimationFrame(paint)
  }

  createResizeObserver(
    () => [props.viewport(), props.content(), track],
    () => {
      const element = props.viewport()
      if (!element || !track) return
      setGeometry({content: element.scrollHeight, view: element.clientHeight, track: track.clientHeight})
      schedulePaint()
    },
  )
  createEventListener(() => props.viewport(), 'scroll', schedulePaint, {passive: true})

  const startDrag = (event: PointerEvent): void => {
    const element = props.viewport()
    if (!element || !thumb || event.button !== 0) return
    event.preventDefault()
    thumb.setPointerCapture(event.pointerId)
    setDrag({mode: 'dragging', pointerY: event.clientY, scrollTop: element.scrollTop})
  }

  const moveDrag = (event: PointerEvent): void => {
    const element = props.viewport()
    if (drag.mode !== 'dragging' || !element) return
    const span = travel()
    if (span <= 0) return
    element.scrollTop = drag.scrollTop + ((event.clientY - drag.pointerY) / span) * reach()
  }

  const endDrag = (): void => {
    if (drag.mode === 'idle') return
    setDrag({mode: 'idle'})
  }

  const rollWheel = (event: WheelEvent): void => {
    const element = props.viewport()
    if (!element) return
    event.preventDefault()
    element.scrollBy({top: wheelPixels(event, element), behavior: 'auto'})
  }

  createEventListener(() => track, 'wheel', rollWheel, {passive: false})

  const pageTrack = (event: PointerEvent): void => {
    const element = props.viewport()
    if (!element || event.target !== track || event.button !== 0) return
    const top = readProgress(element) * travel()
    const forward = event.offsetY > top + thumbHeight()
    if (!forward && event.offsetY >= top) return
    element.scrollBy({
      top: forward ? geometry.view : -geometry.view,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
  }

  return (
    <div
      ref={(element) => (track = element)}
      aria-hidden="true"
      data-thread-scrollbar
      data-thread-chrome
      data-shown={shown() ? '' : undefined}
      class={TRACK}
      onPointerDown={pageTrack}
    >
      <div
        ref={(element) => (thumb = element)}
        data-dragging={drag.mode === 'dragging' ? '' : undefined}
        class={THUMB}
        style={{height: `${thumbHeight()}px`}}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      />
    </div>
  )
}
