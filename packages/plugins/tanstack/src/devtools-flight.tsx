import {For, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {Deferred, Effect, FiberMap, Option, Queue, Stream, SubscriptionRef} from 'effect'
import {z} from 'zod'
import {Slot, type Context, type IconName, type PanelState} from '@conciv/frontend-plugin-api'
import {FlightMachine} from './devtools-flight-machine.js'
import {accessorStream, runInOwnerScope} from './solid-runtime.js'
import {tanstackLogo} from './tanstack-logo.js'

type Devtool = FlightMachine.Devtool

type Tab = 'router' | 'query'

export type FlightTargets = {
  readonly set: (id: Tab, element: HTMLElement | undefined) => void
  readonly get: (id: Tab) => HTMLElement | undefined
}

type Flier = {readonly ref: (element: HTMLImageElement) => void}

type Point = {readonly x: number; readonly y: number}

const DEVTOOLS = FlightMachine.DEVTOOLS

const BUTTONS: Record<Devtool, string> = {
  router: 'button[aria-label="Open TanStack Router Devtools"]',
  query: 'button[aria-label="Open Tanstack query devtools"]',
  unified: 'button[aria-label^="Open TanStack Devtools"]',
}

const HIDE: Record<Devtool, readonly string[]> = {
  router: [BUTTONS.router],
  query: [BUTTONS.query, `.tsqd-open-btn-container:has(> ${BUTTONS.query})`],
  unified: [BUTTONS.unified],
}

const NAMES: Record<Devtool, string> = {router: 'Router devtools', query: 'Query devtools', unified: 'Devtools'}

const TABS: Record<Devtool, readonly Tab[]> = {router: ['router'], query: ['query'], unified: ['router', 'query']}

const TAB_TITLES: Record<Tab, string> = {router: 'Router', query: 'Query'}

const Stored = z.object({flown: z.array(z.enum(DEVTOOLS)), hidden: z.array(z.enum(DEVTOOLS))})

const LOGO_URL = `data:image/svg+xml,${encodeURIComponent(tanstackLogo)}`

const DURATION = 1100

const WAIT_LIMIT = DURATION

const ARC = 0.35

export function createFlightTargets(): FlightTargets {
  const [elements, setElements] = createStore<Partial<Record<Tab, HTMLElement>>>({})
  return {set: (id, element) => setElements(id, element), get: (id) => elements[id]}
}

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

function parkFlier(element: HTMLImageElement, from: DOMRect): void {
  const point = center(from)
  element.style.setProperty('offset-path', `path("M ${point.x} ${point.y}")`)
  element.style.setProperty('transform', `scale(${readStartScale(element, from)})`)
  element.style.setProperty('opacity', '1')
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

function readButtonRect(id: Devtool): DOMRect | undefined {
  return document.querySelector<HTMLElement>(BUTTONS[id])?.getBoundingClientRect()
}

function readButtons(): readonly Devtool[] {
  return DEVTOOLS.filter((id) => document.querySelector(BUTTONS[id]) !== null)
}

function buttonEvents(): Stream.Stream<FlightMachine.Event> {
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
  ).pipe(
    Stream.changesWith((previous, next) => previous.join() === next.join()),
    Stream.map((present) =>
      DEVTOOLS.map((id): FlightMachine.Event => ({type: present.includes(id) ? 'found' : 'lost', id})),
    ),
    Stream.flattenIterable,
  )
}

function readLayoutEvents(tabs: Readonly<Record<Tab, PanelState>>): readonly FlightMachine.Event[] {
  const ready = DEVTOOLS.filter((id) => TABS[id].some((tab) => tabs[tab] !== 'closed'))
  if (ready.length === 0) return [{type: 'closed'}]
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return ready.map((id) => ({type: 'ready', id, reduced}))
}

function hideRule(state: FlightMachine.State): string {
  const hidden = DEVTOOLS.filter((id) => FlightMachine.isHiding(state.phases[id]))
  return hidden
    .flatMap((id) => HIDE[id])
    .map((selector) => `${selector}{display:none !important}`)
    .join('')
}

function readRootAnimations(target: HTMLElement): readonly Animation[] {
  const root = target.getRootNode()
  return root instanceof ShadowRoot || root instanceof Document ? root.getAnimations() : []
}

function movesTarget(animation: Animation, target: HTMLElement): boolean {
  const effect = animation.effect
  return effect instanceof KeyframeEffect && effect.target !== null && effect.target.contains(target)
}

function settle(target: HTMLElement): Effect.Effect<void> {
  return Effect.promise(() =>
    Promise.allSettled(
      readRootAnimations(target)
        .filter((animation) => movesTarget(animation, target))
        .map((animation) => animation.finished),
    ),
  ).pipe(Effect.timeoutOption(WAIT_LIMIT), Effect.asVoid)
}

function toastDescription(id: Devtool, listed: readonly Tab[]): string {
  const tabs = listed.map((tab) => TAB_TITLES[tab])
  return `TanStack's floating ${NAMES[id]} button is hidden on the page. Open it from conciv's ${tabs.join(' and ')} ${tabs.length > 1 ? 'tabs' : 'tab'}.`
}

export function addDevtoolsFlight(ctx: Context, targets: FlightTargets, logo: IconName): void {
  const store = ctx.storage.store('devtools-flight', {
    schema: Stored,
    initial: {flown: [], hidden: []},
    scope: 'project',
  })
  const [fliers, setFliers] = createStore<Partial<Record<Devtool, readonly Flier[]>>>({})
  const tabKey = (tab: Tab) => `${ctx.id}:${tab}-devtools`
  const tabState = (tab: Tab): PanelState => {
    const session = ctx.sessions.attached()
    return session === undefined ? 'closed' : ctx.layout.state(tabKey(tab), session)
  }
  const listedTabs = (id: Devtool): readonly Tab[] => {
    const listed = TABS[id].filter((tab) => tabState(tab) !== 'closed')
    return listed.length > 0 ? listed : TABS[id]
  }
  const loaded = accessorStream(() => store.value)
  const layout = accessorStream(() => ({router: tabState('router'), query: tabState('query')}))

  ctx.add(Slot, {
    at: 'page.overlay',
    hides: false,
    render: (): JSX.Element => (
      <For each={DEVTOOLS}>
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

  runInOwnerScope(
    Effect.gen(function* () {
      const state = yield* SubscriptionRef.make(FlightMachine.initial)
      const inbox = yield* Queue.unbounded<FlightMachine.Event>()
      const flights = yield* FiberMap.make<Devtool>()
      const style = yield* Effect.acquireRelease(
        Effect.sync(() => {
          const element = document.createElement('style')
          element.dataset.conciv = 'tanstack-devtools-hidden'
          document.head.append(element)
          return element
        }),
        (element) => Effect.sync(() => element.remove()),
      )

      const flyTo = (tab: Tab, from: DOMRect, flier: Deferred.Deferred<HTMLImageElement>) =>
        Effect.gen(function* () {
          const mounted = yield* Deferred.await(flier).pipe(Effect.timeoutOption(WAIT_LIMIT))
          if (Option.isNone(mounted)) return
          const element = mounted.value
          const target = targets.get(tab)
          if (target === undefined || !hasSize(from) || !hasSize(element.getBoundingClientRect())) return
          parkFlier(element, from)
          yield* settle(target)
          const to = target.getBoundingClientRect()
          if (!hasSize(to)) return
          const animation = yield* Effect.acquireRelease(
            Effect.sync(() => startFlight(element, from, to)),
            (running) => Effect.sync(() => running.cancel()),
          )
          yield* Effect.promise(() =>
            animation.finished.then(
              () => bump(target),
              () => undefined,
            ),
          )
        })

      const fly = (id: Devtool, from: DOMRect | undefined) =>
        Effect.gen(function* () {
          const landing = listedTabs(id).map((tab) => ({tab, element: Deferred.makeUnsafe<HTMLImageElement>()}))
          yield* Effect.acquireRelease(
            Effect.sync(() =>
              setFliers(
                id,
                landing.map((flier) => ({
                  ref: (element: HTMLImageElement) => void Deferred.doneUnsafe(flier.element, Effect.succeed(element)),
                })),
              ),
            ),
            () => Effect.sync(() => setFliers(id, undefined)),
          )
          if (from !== undefined)
            yield* Effect.forEach(landing, (flier) => flyTo(flier.tab, from, flier.element), {
              concurrency: 'unbounded',
              discard: true,
            })
        }).pipe(Effect.scoped, Effect.andThen(Queue.offer(inbox, {type: 'landed', id})))

      const perform = (action: FlightMachine.Action, next: FlightMachine.State) => {
        switch (action.type) {
          case 'fly':
            return Effect.suspend(() =>
              FiberMap.run(flights, action.id, fly(action.id, readButtonRect(action.id))),
            ).pipe(Effect.asVoid)
          case 'cancel':
            return FiberMap.remove(flights, action.id).pipe(
              Effect.andThen(Queue.offer(inbox, {type: 'landed', id: action.id})),
            )
          case 'hide':
          case 'show':
            return Effect.sync(() => {
              style.textContent = hideRule(next)
            })
          case 'toast':
            return Effect.sync(() => {
              ctx.toast.show({
                title: `TanStack ${NAMES[action.id]} moved into conciv`,
                description: toastDescription(action.id, listedTabs(action.id)),
                icon: logo,
                actions: [
                  {
                    label: "Show TanStack's button",
                    run: () => void Queue.offerUnsafe(inbox, {type: 'restore', id: action.id}),
                  },
                ],
              })
            })
          case 'persist':
            return Effect.sync(() => store.set({flown: action.flown, hidden: action.hidden}))
        }
      }

      const performLogged = (action: FlightMachine.Action, next: FlightMachine.State) =>
        perform(action, next).pipe(
          Effect.catchCause((cause) => Effect.logError(`tanstack: devtools flight ${action.type} failed`, cause)),
        )

      const dispatch = (event: FlightMachine.Event) =>
        SubscriptionRef.modify(state, (current) => {
          const step = FlightMachine.transitionFlight(current, event)
          return [step, step.state]
        }).pipe(
          Effect.flatMap((step) =>
            Effect.forEach(step.effects, (action) => performLogged(action, step.state), {discard: true}),
          ),
        )

      const storedEvents = loaded.pipe(
        Stream.filter((value) => value !== undefined),
        Stream.map((value): FlightMachine.Event => ({type: 'loaded', flown: value.flown, hidden: value.hidden})),
      )
      const first = yield* Stream.runHead(storedEvents)
      if (Option.isNone(first)) return
      yield* dispatch(first.value)
      yield* Stream.mergeAll(
        [
          storedEvents,
          buttonEvents(),
          layout.pipe(Stream.map(readLayoutEvents), Stream.flattenIterable),
          Stream.fromQueue(inbox),
        ],
        {concurrency: 'unbounded'},
      ).pipe(Stream.runForEach(dispatch))
    }),
  )
}
