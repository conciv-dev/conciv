import {createEffect, onCleanup, onMount, type Accessor, type JSX} from 'solid-js'
import {createResizeObserver} from '@solid-primitives/resize-observer'

const RUN_TRAVEL = '[transition:translate_var(--rail-travel,300ms)_var(--chat-ease)] motion-reduce:transition-none'
const RUN_WINDOW = 'absolute start-0 w-[var(--chat-trace-gutter)] h-[var(--rail-height,0px)] overflow-hidden'
const SVG_CLASS =
  'absolute top-0 start-0 w-[var(--chat-trace-gutter)] overflow-visible pointer-events-none rtl:-scale-x-100 origin-center'
const RUN_FADE_CLASS =
  'absolute top-0 start-0 w-[var(--chat-trace-gutter)] h-0 pointer-events-none [transition:opacity_300ms_var(--chat-ease)] motion-reduce:transition-none'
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
    <div ref={(element) => (runFade = element)} aria-hidden="true" class={RUN_FADE_CLASS} style={{opacity: 0}}>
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
  )
}
