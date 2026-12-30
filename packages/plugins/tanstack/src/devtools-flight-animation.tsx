import {delay} from 'es-toolkit'
import {For, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {tanstackLogo} from './tanstack-logo.js'
import * as FlightMachine from './devtools-flight-machine.js'
import {type Context, Slot} from '@conciv/frontend-plugin-api'

type Devtool = FlightMachine.Devtool

type Tab = FlightMachine.Tab

export type FlightTargets = {
  readonly set: (id: Tab, element: HTMLElement | undefined) => void
  readonly get: (id: Tab) => HTMLElement | undefined
}

export function createFlightTargets(): FlightTargets {
  const [elements, setElements] = createStore<Partial<Record<Tab, HTMLElement>>>({})
  return {set: (id, element) => setElements(id, element), get: (id) => elements[id]}
}

type Flier = {readonly ref: (element: HTMLImageElement) => void}

type Point = {readonly x: number; readonly y: number}

const LOGO_URL = `data:image/svg+xml,${encodeURIComponent(tanstackLogo)}`

const DURATION = 1100

const WAIT_LIMIT = DURATION

const ARC = 0.35

function center(rect: DOMRect): Point {
  return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2}
}

function flightPath(from: Point, to: Point): string {
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const control = {x: (from.x + to.x) / 2, y: Math.max(Math.min(from.y, to.y) - distance * ARC, 0)}
  return `path("M ${from.x} ${from.y} Q ${control.x} ${control.y} ${to.x} ${to.y}")`
}

function readStartScale(element: HTMLImageElement, from: DOMRect): number {
  return Math.min(from.width, from.height) / element.getBoundingClientRect().width
}

function startFlight(element: HTMLImageElement, from: DOMRect, to: DOMRect): Animation {
  const size = element.getBoundingClientRect().width
  const start = readStartScale(element, from)
  const end = (Math.min(to.width, to.height) * 0.6) / size
  element.style.setProperty('offset-path', flightPath(center(from), center(to)))
  return element.animate(
    [
      {offsetDistance: '0%', transform: `scale(${start}) rotate(0deg)`, opacity: 1},
      {offsetDistance: '35%', transform: `scale(${start * 1.25}) rotate(-25deg)`, opacity: 1, offset: 0.3},
      {offsetDistance: '100%', transform: `scale(${end}) rotate(360deg)`, opacity: 0.2},
    ],
    {duration: DURATION, easing: 'cubic-bezier(0.55, 0, 0.25, 1)', fill: 'forwards'},
  )
}

function bump(target: HTMLElement): void {
  target.animate([{transform: 'scale(1)'}, {transform: 'scale(1.18)'}, {transform: 'scale(1)'}], {
    duration: 320,
    easing: 'ease-out',
  })
}

function hasSize(rect: DOMRect): boolean {
  return rect.width > 0 && rect.height > 0
}

function waitForFlier(flier: Promise<HTMLImageElement>, signal: AbortSignal): Promise<HTMLImageElement | undefined> {
  const stopWaiting = (): undefined => undefined
  return Promise.race([flier, delay(WAIT_LIMIT, {signal}).then(stopWaiting, stopWaiting)])
}

export function addFliers(ctx: Context, targets: FlightTargets) {
  const [fliers, setFliers] = createStore<Partial<Record<Devtool, readonly Flier[]>>>({})

  ctx.add(Slot, {
    at: 'page.overlay',
    hides: false,
    render: (): JSX.Element => (
      <For each={FlightMachine.DEVTOOLS}>
        {(id) => (
          <For each={fliers[id]}>
            {(flier) => (
              <img
                src={LOGO_URL}
                alt=""
                aria-hidden="true"
                class="opacity-0 size-10 pointer-events-none left-0 top-0 fixed"
                style={{'offset-rotate': '0deg'}}
                ref={flier.ref}
              />
            )}
          </For>
        )}
      </For>
    ),
  })

  const flyTo = async (
    tab: Tab,
    from: DOMRect,
    flier: Promise<HTMLImageElement>,
    signal: AbortSignal,
  ): Promise<void> => {
    const element = await waitForFlier(flier, signal)
    if (element === undefined || signal.aborted) return
    const target = targets.get(tab)
    if (target === undefined || !hasSize(from) || !hasSize(element.getBoundingClientRect())) return
    const to = target.getBoundingClientRect()
    if (!hasSize(to)) return
    const animation = startFlight(element, from, to)
    const stop = () => animation.cancel()
    signal.addEventListener('abort', stop, {once: true})
    try {
      await animation.finished.then(
        () => bump(target),
        () => undefined,
      )
    } finally {
      signal.removeEventListener('abort', stop)
      animation.cancel()
    }
  }

  return async (id: Devtool, tabs: readonly Tab[], from: DOMRect | undefined, signal: AbortSignal): Promise<void> => {
    const landing = tabs.map((tab) => ({tab, element: Promise.withResolvers<HTMLImageElement>()}))
    const clear = () => setFliers(id, undefined)
    setFliers(
      id,
      landing.map((flier) => ({ref: (element: HTMLImageElement) => flier.element.resolve(element)})),
    )
    signal.addEventListener('abort', clear, {once: true})
    try {
      if (from === undefined) return
      const flown = await Promise.allSettled(
        landing.map((flier) => flyTo(flier.tab, from, flier.element.promise, signal)),
      )
      const failures = flown.filter((flight) => flight.status === 'rejected').map((flight) => flight.reason)
      if (failures.length > 0) throw new AggregateError(failures, `${id} could not fly into ${tabs.join(' and ')}`)
    } finally {
      signal.removeEventListener('abort', clear)
      if (!signal.aborted) clear()
    }
  }
}
