import {createResizeObserver} from '@solid-primitives/resize-observer'
import {type Accessor, createEffect, type JSX, onCleanup, onMount} from 'solid-js'

const RAIL_LINE = 'before:w-px before:[background-color:var(--chat-border-strong)] before:pointer-events-none'
const JOIN_ABOVE = `before:content-empty before:absolute before:bottom-full before:start-[var(--chat-mark)] ${RAIL_LINE}`
const RAIL_CARD =
  'relative [--rail-at:calc(var(--chat-trace-gutter)/2+var(--text-sm-fontSize)*0.625*var(--optical-scale,1)+1px)] before:content-empty before:absolute before:start-[calc(var(--chat-trace-gutter)/2)] before:border-solid before:border-s before:border-strong before:pointer-events-none'
const RAIL_CARD_JOINED = `${RAIL_CARD} before:top-[calc(-1*var(--chat-turn-gap))]`
const RAIL_CARD_TICK =
  'after:content-empty after:absolute after:top-[calc(var(--rail-at)-0.5px)] after:start-[calc(var(--chat-trace-gutter)/2+1px)] after:w-[calc(var(--chat-trace-content)-var(--chat-trace-gutter)/2-1px)] after:h-px after:[background-color:var(--chat-border-strong)] after:pointer-events-none'
const RUN_TRAVEL = '[transition:translate_var(--rail-travel,300ms)_var(--ease-out)] motion-reduce:transition-none'
const RUN_WINDOW = 'absolute start-0 w-[var(--chat-trace-gutter)] h-[var(--rail-height,0px)] overflow-hidden'

export const RAIL_SPINE = `relative [--rail-tick:block] [--rail-elbow:none] before:content-empty before:absolute before:top-0 before:bottom-[calc(-1*var(--spacing))] before:start-[calc(var(--chat-trace-gutter)/2)] ${RAIL_LINE}`
export const RAIL_ROWS =
  '[&>li]:relative [&>li]:[--rail-tick:block] [&>li]:[--rail-elbow:none] [&>li]:before:content-empty [&>li]:before:absolute [&>li]:before:top-0 [&>li]:before:bottom-[calc(-1*var(--spacing))] [&>li]:before:start-[calc(var(--chat-trace-gutter)/2)] [&>li]:before:w-px [&>li]:before:[background-color:var(--chat-border-strong)] [&>li]:before:pointer-events-none'
export const RAIL_END =
  '[&>li:last-child]:before:hidden [&>li:last-child]:[--rail-tick:none] [&>li:last-child]:[--rail-elbow:block]'
export const RAIL_MARK =
  'before:content-empty before:absolute before:top-[calc(var(--rail-at,50%)-0.5px)] before:start-[calc(var(--chat-trace-gutter)/2+1px)] before:w-[calc(var(--chat-trace-gutter)/2-1px)] before:h-px before:[background-color:var(--chat-border-strong)] before:pointer-events-none before:[display:var(--rail-tick,none)] after:content-empty after:absolute after:top-0 after:start-[calc(var(--chat-trace-gutter)/2)] after:w-[calc(var(--chat-trace-gutter)/2)] after:h-[calc(var(--rail-at,50%)+0.5px)] after:border-solid after:border-s after:border-b after:border-strong after:rounded-es-xs after:pointer-events-none after:[display:var(--rail-elbow,none)]'
export const RAIL_RESET = '[--rail-tick:none] [--rail-elbow:none]'
export const RAIL_JOIN_ABOVE = `${JOIN_ABOVE} before:h-[var(--chat-turn-gap)]`
export const RAIL_JOIN_ROW = `${JOIN_ABOVE} before:h-[var(--spacing)]`
export const RAIL_CARD_ELBOW = `${RAIL_CARD_JOINED} before:w-[calc(var(--chat-trace-content)-var(--chat-trace-gutter)/2)] before:h-[calc(var(--chat-turn-gap)+var(--rail-at)+0.5px)] before:border-b before:rounded-es-xs`
export const RAIL_CARD_TEE = `${RAIL_CARD_JOINED} before:bottom-0 ${RAIL_CARD_TICK}`
export const RAIL_CARD_HEAD = `${RAIL_CARD} before:inset-y-0 ${RAIL_CARD_TICK}`

const SVG_CLASS =
  'absolute top-0 start-0 w-[var(--chat-trace-gutter)] overflow-visible pointer-events-none rtl:-scale-x-100 origin-center'
const RUN_LAYER_CLASS = 'absolute inset-0 overflow-clip pointer-events-none'
const RUN_FADE_CLASS =
  'absolute top-0 start-0 w-[var(--chat-trace-gutter)] h-0 pointer-events-none [transition:opacity_300ms_var(--ease-out)] motion-reduce:transition-none'
const RUN_BOTTOM_CLASS = `${RUN_WINDOW} bottom-0 [translate:0_var(--rail-bottom,0px)] ${RUN_TRAVEL}`
const RUN_TOP_CLASS = `${RUN_WINDOW} top-full [translate:0_calc(var(--rail-top,0px)-var(--rail-bottom,0px))] ${RUN_TRAVEL}`
const RUN_SHIFT_CLASS = `absolute top-0 start-0 [translate:0_calc(-1*var(--rail-top,0px))] ${RUN_TRAVEL}`
const RUN_PATH_CLASS = 'stroke-primary stroke-1 fill-none'

type RunGeometry = {
  gutter: number
  height: number
  from: number | undefined
  to: number | undefined
}

function spineX(gutter: number): number {
  return Math.round(gutter / 2) + 0.5
}

function writeAttribute(element: Element, name: string, value: string): void {
  if (element.getAttribute(name) === value) return
  element.setAttribute(name, value)
}

function writeStyleProperty(element: HTMLElement, name: string, value: string): void {
  if (element.style.getPropertyValue(name) === value) return
  element.style.setProperty(name, value)
}

function lineAnchor(item: Element, gutter: number): number {
  const line = item.querySelector('[data-rail-line]')
  if (!line) return item.getBoundingClientRect().top + gutter / 2
  const rect = line.getBoundingClientRect()
  return rect.top + rect.height / 2
}

function gutterToken(root: HTMLElement): number {
  return Number.parseFloat(getComputedStyle(root).getPropertyValue('--chat-trace-gutter'))
}

function geometryKey(geometry: RunGeometry): string {
  return `${geometry.gutter}|${geometry.height}|${geometry.from}|${geometry.to}`
}

export function TraceRail(props: {
  root: Accessor<HTMLElement | undefined>
  header: Accessor<HTMLElement | undefined>
  list: Accessor<HTMLUListElement | undefined>
  liveKey: Accessor<string | undefined>
  open: Accessor<boolean>
}): JSX.Element {
  let runFade: HTMLDivElement | undefined
  let runSvg: SVGSVGElement | undefined
  let runLine: SVGPathElement | undefined
  let pendingFrame: number | undefined
  let travelFrame: number | undefined
  let drawnKey: string | undefined

  const readGeometry = (): RunGeometry | undefined => {
    const root = props.root()
    if (!root) return undefined
    const gutter = gutterToken(root)
    if (!(gutter > 0)) return undefined
    const rootRect = root.getBoundingClientRect()
    if (rootRect.height === 0) return undefined
    const list = props.open() ? props.list() : undefined
    const items = list
      ? Array.from(list.querySelectorAll(':scope > li')).filter((item) => item.getBoundingClientRect().height > 0)
      : []
    const runningIndex = items.findIndex((item) => item.hasAttribute('data-trace-live'))
    const running = items[runningIndex]
    if (!running) return {gutter, height: rootRect.height, from: undefined, to: undefined}
    const above = items[runningIndex - 1] ?? props.header()
    const from = above ? lineAnchor(above, gutter) : rootRect.top
    return {gutter, height: rootRect.height, from: from - rootRect.top, to: lineAnchor(running, gutter) - rootRect.top}
  }

  const drawRunSegment = (geometry: RunGeometry): void => {
    if (!runFade || !runSvg || !runLine) return
    writeAttribute(runSvg, 'width', `${geometry.gutter}`)
    writeAttribute(runSvg, 'height', `${geometry.height}`)
    const x = spineX(geometry.gutter)
    writeAttribute(runLine, 'd', `M ${x} 0 L ${x} ${geometry.height}`)
    writeStyleProperty(runFade, '--rail-height', `${geometry.height}px`)
    if (geometry.from === undefined || geometry.to === undefined) {
      writeStyleProperty(runFade, 'opacity', '0')
      return
    }
    writeStyleProperty(runFade, '--rail-top', `${geometry.from}px`)
    writeStyleProperty(runFade, '--rail-bottom', `${geometry.to}px`)
    writeStyleProperty(runFade, 'opacity', '1')
  }

  const draw = (beforeWrite?: () => void): void => {
    const geometry = readGeometry()
    if (!geometry) return
    const key = geometryKey(geometry)
    if (key === drawnKey) return
    drawnKey = key
    beforeWrite?.()
    drawRunSegment(geometry)
  }

  const schedule = (): void => {
    if (pendingFrame !== undefined) return
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = undefined
      draw()
    })
  }

  const settleTravel = (): void => {
    runFade?.style.setProperty('--rail-travel', '0ms')
    if (travelFrame !== undefined) return
    travelFrame = requestAnimationFrame(() => {
      travelFrame = undefined
      runFade?.style.removeProperty('--rail-travel')
    })
  }

  const observeResize = (): void => {
    draw(settleTravel)
  }

  onCleanup(() => {
    if (pendingFrame !== undefined) cancelAnimationFrame(pendingFrame)
    if (travelFrame !== undefined) cancelAnimationFrame(travelFrame)
  })

  onMount(() => {
    runFade?.style.setProperty('transition', 'none')
    runFade?.style.setProperty('--rail-travel', '0ms')
    draw()
    runFade?.getBoundingClientRect()
    requestAnimationFrame(() => {
      runFade?.style.removeProperty('transition')
      runFade?.style.removeProperty('--rail-travel')
    })
    createResizeObserver(() => [props.root(), props.list()], observeResize)
  })

  createEffect(() => {
    props.open()
    draw()
  })

  createEffect(() => {
    props.liveKey()
    schedule()
  })

  return (
    <div aria-hidden="true" class={RUN_LAYER_CLASS}>
      <div ref={(element) => (runFade = element)} class={RUN_FADE_CLASS} style={{opacity: 0}}>
        <div class={RUN_BOTTOM_CLASS}>
          <div class={RUN_TOP_CLASS}>
            <div class={RUN_SHIFT_CLASS}>
              <svg ref={(element) => (runSvg = element)} class={SVG_CLASS}>
                <path ref={(element) => (runLine = element)} d="" class={RUN_PATH_CLASS} />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
