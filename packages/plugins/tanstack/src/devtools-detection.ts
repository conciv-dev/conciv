import {createStore} from 'solid-js/store'
import {Effect, Queue, Stream, SubscriptionRef} from 'effect'
import * as FlightMachine from './devtools-flight-machine.js'

type Devtool = FlightMachine.Devtool

export type Tab = 'router' | 'query'

export type Detection = {readonly tabs: Readonly<Record<Tab, boolean>>; readonly buttons: readonly Devtool[]}

export type FlightTargets = {
  readonly set: (id: Tab, element: HTMLElement | undefined) => void
  readonly get: (id: Tab) => HTMLElement | undefined
  readonly detected: SubscriptionRef.SubscriptionRef<Detection>
}

export const BUTTONS: Record<Devtool, string> = {
  router: 'button[aria-label="Open TanStack Router Devtools"]',
  query: 'button[aria-label="Open Tanstack query devtools"]',
  unified: 'button[aria-label^="Open TanStack Devtools"]',
}

export const TABS: Record<Devtool, readonly Tab[]> = {
  router: ['router'],
  query: ['query'],
  unified: ['router', 'query'],
}

export function createFlightTargets(): FlightTargets {
  const [elements, setElements] = createStore<Partial<Record<Tab, HTMLElement>>>({})
  return {
    set: (id, element) => setElements(id, element),
    get: (id) => elements[id],
    detected: Effect.runSync(SubscriptionRef.make<Detection>({tabs: {router: false, query: false}, buttons: []})),
  }
}

export function hasTab(detection: Detection, id: Devtool): boolean {
  return id === 'unified'
    ? detection.buttons.includes(id) && TABS[id].some((tab) => detection.tabs[tab])
    : detection.tabs[id]
}

export function readButtonRect(id: Devtool): DOMRect | undefined {
  return document.querySelector<HTMLElement>(BUTTONS[id])?.getBoundingClientRect()
}

function readButtons(): readonly Devtool[] {
  return FlightMachine.DEVTOOLS.filter((id) => document.querySelector(BUTTONS[id]) !== null)
}

export function presentButtons(): Stream.Stream<readonly Devtool[]> {
  return Stream.callback<readonly Devtool[]>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const emit = () => void Queue.offerUnsafe(queue, readButtons())
        const observer = new MutationObserver(emit)
        observer.observe(document.body, {childList: true, subtree: true})
        emit()
        return observer
      }),
      (observer) => Effect.sync(() => observer.disconnect()),
    ),
  ).pipe(Stream.changesWith((previous, next) => previous.join() === next.join()))
}
