import {Effect, FiberMap, Option, Queue, Ref, Stream, SubscriptionRef} from 'effect'
import {z} from 'zod'
import type {Context, IconName, PanelState} from '@conciv/frontend-plugin-api'
import {
  DEVTOOLS_ANNOUNCE_EVENT,
  DEVTOOLS_ASK_EVENT,
  DEVTOOLS_GONE_EVENT,
  DEVTOOLS_SHOWN_EVENT,
  type DevtoolsAnnounce,
  type DevtoolsGone,
  type DevtoolsShown,
} from './devtools-channel.js'
import * as FlightMachine from './devtools-flight-machine.js'
import {addFliers, TABS, type FlightTargets, type Tab} from './devtools-flight-animation.js'
import {makeSavedButtons} from './devtools-saved.js'
import {showMovedToast} from './devtools-toast.js'
import {accessorStream, runInOwnerScope} from './solid-runtime.js'

type Devtool = FlightMachine.Devtool

export type Announced = Readonly<Partial<Record<Devtool, HTMLElement>>>

const Announce = z.object({
  devtool: z.enum(FlightMachine.DEVTOOLS),
  element: z.instanceof(HTMLElement),
}) satisfies z.ZodType<DevtoolsAnnounce>

const Gone = Announce.pick({devtool: true}) satisfies z.ZodType<DevtoolsGone>

function readDetail(event: Event): unknown {
  return event instanceof CustomEvent ? event.detail : undefined
}

function withoutDevtool(announced: Announced, devtool: Devtool): Announced {
  const {[devtool]: _gone, ...rest} = announced
  return rest
}

function listenForDevtools(): Stream.Stream<(announced: Announced) => Announced> {
  return Stream.callback<(announced: Announced) => Announced>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const announce = (event: Event) => {
          const detail = Announce.safeParse(readDetail(event))
          if (detail.success)
            Queue.offerUnsafe(queue, (announced) => ({...announced, [detail.data.devtool]: detail.data.element}))
        }
        const gone = (event: Event) => {
          const detail = Gone.safeParse(readDetail(event))
          if (detail.success) Queue.offerUnsafe(queue, (announced) => withoutDevtool(announced, detail.data.devtool))
        }
        window.addEventListener(DEVTOOLS_ANNOUNCE_EVENT, announce)
        window.addEventListener(DEVTOOLS_GONE_EVENT, gone)
        window.dispatchEvent(new CustomEvent(DEVTOOLS_ASK_EVENT))
        return () => {
          window.removeEventListener(DEVTOOLS_ANNOUNCE_EVENT, announce)
          window.removeEventListener(DEVTOOLS_GONE_EVENT, gone)
        }
      }),
      (stop) => Effect.sync(stop),
    ),
  )
}

function tellShown(devtool: Devtool, shown: boolean) {
  return Effect.sync(() =>
    window.dispatchEvent(new CustomEvent<DevtoolsShown>(DEVTOOLS_SHOWN_EVENT, {detail: {devtool, shown}})),
  )
}

const TRIGGER_WAIT = 1000

const TRIGGERS: Readonly<Record<Devtool, string>> = {
  router: 'button[aria-label="Open TanStack Router Devtools"]',
  query: 'button[aria-label="Open Tanstack query devtools"]',
  unified: 'button[aria-label^="Open TanStack Devtools"]',
}

function waitForTriggerRect(id: Devtool, announced: HTMLElement): Effect.Effect<DOMRect | undefined> {
  const element = id === 'unified' ? document.body : announced
  return Stream.callback<void>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new MutationObserver(() => Queue.offerUnsafe(queue, undefined))
        observer.observe(element, {childList: true, subtree: true})
        Queue.offerUnsafe(queue, undefined)
        return observer
      }),
      (observer) => Effect.sync(() => observer.disconnect()),
    ),
  ).pipe(
    Stream.map(() => element.querySelector<HTMLButtonElement>(TRIGGERS[id])),
    Stream.filter((trigger): trigger is HTMLButtonElement => trigger !== null),
    Stream.runHead,
    Effect.timeoutOption(TRIGGER_WAIT),
    Effect.map((trigger) => Option.getOrUndefined(Option.flatten(trigger))?.getBoundingClientRect()),
  )
}

function isShown(state: PanelState): boolean {
  return state === 'open' || state === 'visible'
}

function readPageEvents(present: Announced, tabs: Readonly<Record<Tab, PanelState>>): readonly FlightMachine.Event[] {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return FlightMachine.DEVTOOLS.map((id): FlightMachine.Event => {
    if (present[id] === undefined) return {type: 'lost', id}
    return TABS[id].some((tab) => isShown(tabs[tab])) ? {type: 'ready', id, reduced} : {type: 'closed', id}
  })
}

export type DevtoolsFlight = {
  readonly state: SubscriptionRef.SubscriptionRef<FlightMachine.State>
  readonly announced: SubscriptionRef.SubscriptionRef<Announced>
  readonly send: (event: FlightMachine.Event) => void
}

export function addDevtoolsFlight(ctx: Context, targets: FlightTargets, logo: IconName): DevtoolsFlight {
  const state = Effect.runSync(SubscriptionRef.make(FlightMachine.initial))
  const announced = Effect.runSync(SubscriptionRef.make<Announced>({}))
  const inbox = Effect.runSync(Queue.unbounded<FlightMachine.Event>())
  const tabState = (tab: Tab): PanelState => {
    const session = ctx.sessions.attached()
    return session === undefined ? 'closed' : ctx.layout.state(`${ctx.id}:${tab}-devtools`, session)
  }
  const listedTabs = (id: Devtool): readonly Tab[] => {
    const listed = TABS[id].filter((tab) => isShown(tabState(tab)))
    return listed.length > 0 ? listed : TABS[id]
  }
  const layout = accessorStream(() => ({router: tabState('router'), query: tabState('query')}))
  const fly = addFliers(ctx, targets)

  runInOwnerScope(
    Effect.gen(function* () {
      const flights = yield* FiberMap.make<Devtool>()
      const store = yield* makeSavedButtons(ctx.client)

      yield* listenForDevtools().pipe(
        Stream.runForEach((change) => SubscriptionRef.update(announced, change)),
        Effect.forkScoped({startImmediately: true}),
      )

      const answerPresent = Effect.gen(function* () {
        const current = yield* SubscriptionRef.get(state)
        const present = yield* SubscriptionRef.get(announced)
        yield* Effect.forEach(
          FlightMachine.DEVTOOLS.filter((id) => present[id] !== undefined && current.buttons[id] !== 'animating'),
          (id) => tellShown(id, !FlightMachine.isHiding(current.buttons[id])),
          {discard: true},
        )
      })

      const perform = (action: FlightMachine.Action) => {
        switch (action.type) {
          case 'fly':
            return FiberMap.run(
              flights,
              action.id,
              Effect.gen(function* () {
                const element = (yield* SubscriptionRef.get(announced))[action.id]
                const from = element === undefined ? undefined : yield* waitForTriggerRect(action.id, element)
                yield* tellShown(action.id, false)
                yield* fly(action.id, listedTabs(action.id), from)
                yield* Queue.offer(inbox, {type: 'landed', id: action.id})
              }),
            ).pipe(Effect.asVoid)
          case 'cancel':
            return FiberMap.remove(flights, action.id)
          case 'hide':
          case 'show':
            return tellShown(action.id, action.type === 'show')
          case 'toast':
            return Effect.sync(() =>
              showMovedToast(ctx, logo, action.id, listedTabs(action.id), () =>
                Queue.offerUnsafe(inbox, {type: 'show', id: action.id}),
              ),
            )
          case 'persist':
            return store.save(action.buttons)
        }
      }

      const dispatch = (event: FlightMachine.Event) =>
        SubscriptionRef.modify(state, (current) => {
          const step = FlightMachine.transitionFlight(current, event)
          return [step, step.state]
        }).pipe(
          Effect.flatMap((step) =>
            Effect.forEach(
              step.effects,
              (action) =>
                perform(action).pipe(
                  Effect.catchCause((cause) =>
                    Effect.logError(`tanstack: devtools flight ${action.type} failed`, cause),
                  ),
                ),
              {discard: true},
            ),
          ),
          Effect.andThen(event.type === 'loaded' ? answerPresent : Effect.void),
        )

      const storedEvents = store.saved.pipe(Stream.map((buttons): FlightMachine.Event => ({type: 'loaded', buttons})))
      const first = yield* Stream.runHead(storedEvents)
      if (Option.isNone(first)) return
      yield* dispatch(first.value)
      const page = yield* Ref.make<readonly FlightMachine.Event[]>([])
      const present = SubscriptionRef.changes(announced).pipe(Stream.tap(() => answerPresent))
      yield* Stream.mergeAll(
        [
          storedEvents.pipe(
            Stream.mapEffect((event) => Ref.get(page).pipe(Effect.map((events) => [event, ...events]))),
            Stream.flattenIterable,
          ),
          Stream.zipLatestWith(present, layout, readPageEvents).pipe(
            Stream.tap((events) => Ref.set(page, events)),
            Stream.flattenIterable,
          ),
          Stream.fromQueue(inbox),
        ],
        {concurrency: 'unbounded'},
      ).pipe(Stream.runForEach(dispatch))
    }),
  )
  return {state, announced, send: (event) => void Queue.offerUnsafe(inbox, event)}
}
