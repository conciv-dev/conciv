import {createMemo, observable, untrack} from 'solid-js'
import {Effect, FiberMap, Option, Queue, Ref, Stream, SubscriptionRef} from 'effect'
import {z} from 'zod'
import type {Context, IconName, PanelState} from '@conciv/frontend-plugin-api'
import {
  DEVTOOLS_ANNOUNCE_EVENT,
  DEVTOOLS_ASK_EVENT,
  DEVTOOLS_CORNERS,
  DEVTOOLS_GONE_EVENT,
  DEVTOOLS_SHOWN_EVENT,
  type DevtoolsAnnounce,
  type DevtoolsShown,
} from './devtools-channel.js'
import * as FlightMachine from './devtools-flight-machine.js'
import {addFliers, TABS, type FlightTargets, type Tab} from './devtools-flight-animation.js'
import {addWrapper, findWrapper, withoutWrapper, type Announced, type Wrapper} from './devtools-wrappers.js'
import {showMovedToast} from './devtools-toast.js'
import {observableStream, runInOwnerScope} from './solid-runtime.js'

type Devtool = FlightMachine.Devtool

const SavedButtons = z.object({
  buttons: z.record(z.enum(FlightMachine.DEVTOOLS), z.enum(FlightMachine.SAVED)),
})

const Announce = z.object({
  devtool: z.enum(FlightMachine.DEVTOOLS),
  element: z.instanceof(HTMLElement),
  corner: z.enum(DEVTOOLS_CORNERS),
}) satisfies z.ZodType<DevtoolsAnnounce>

function readDetail(event: Event): unknown {
  return event instanceof CustomEvent ? event.detail : undefined
}

function listenForDevtools(): Stream.Stream<(announced: Announced) => Announced> {
  return Stream.callback<(announced: Announced) => Announced>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const announce = (event: Event) => {
          const detail = Announce.safeParse(readDetail(event))
          if (detail.success) Queue.offerUnsafe(queue, (announced) => addWrapper(announced, detail.data))
        }
        const gone = (event: Event) => {
          const detail = Announce.safeParse(readDetail(event))
          if (detail.success) Queue.offerUnsafe(queue, (announced) => withoutWrapper(announced, detail.data))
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

const BUTTON_SIZE = 48

const BUTTON_EDGE = 12

function readStartRect({corner, element}: Wrapper): DOMRect {
  if (corner === 'relative') return element.getBoundingClientRect()
  const [y, x] = corner.split('-')
  const far = (length: number) => length - BUTTON_EDGE - BUTTON_SIZE
  const left = x === 'left' ? BUTTON_EDGE : far(window.innerWidth)
  const top =
    y === 'top' ? BUTTON_EDGE : y === 'middle' ? (window.innerHeight - BUTTON_SIZE) / 2 : far(window.innerHeight)
  return new DOMRect(left, top, BUTTON_SIZE, BUTTON_SIZE)
}

function isShown(state: PanelState): boolean {
  return state === 'open' || state === 'visible'
}

function readPageEvents(present: Announced, tabs: Readonly<Record<Tab, PanelState>>): readonly FlightMachine.Event[] {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return FlightMachine.DEVTOOLS.map((id): FlightMachine.Event => {
    if (findWrapper(present, id) === undefined) return {type: 'lost', id}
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
  const announced = Effect.runSync(SubscriptionRef.make<Announced>([]))
  const inbox = Effect.runSync(Queue.unbounded<FlightMachine.Event>())
  const tabState = (tab: Tab): PanelState => {
    const session = ctx.sessions.attached()
    return session === undefined ? 'closed' : ctx.layout.state(`${ctx.id}:${tab}-devtools`, session)
  }
  const listedTabs = (id: Devtool): readonly Tab[] => {
    const listed = TABS[id].filter((tab) => isShown(tabState(tab)))
    return listed.length > 0 ? listed : TABS[id]
  }
  const layout = observableStream(observable(() => ({router: tabState('router'), query: tabState('query')})))
  const fly = addFliers(ctx, targets)
  const server = createMemo(() => ctx.servers.list().find((id) => ctx.servers.get(id)?.builtin === true))
  const saved = createMemo(() => {
    const id = server()
    return id === undefined
      ? undefined
      : ctx.storage.store('devtools-buttons', {
          schema: SavedButtons,
          initial: {buttons: FlightMachine.unseen},
          scope: {server: id},
        })
  })
  const storedButtons = createMemo(() => {
    const store = saved()
    return store?.ready() ? store.value?.buttons : undefined
  })
  const storedEvents = observableStream(observable(storedButtons)).pipe(
    Stream.filter((buttons) => buttons !== undefined),
    Stream.map((buttons): FlightMachine.Event => ({type: 'loaded', buttons})),
  )

  runInOwnerScope(
    Effect.gen(function* () {
      const flights = yield* FiberMap.make<Devtool>()
      yield* Effect.addFinalizer(() =>
        Effect.forEach(FlightMachine.DEVTOOLS, (id) => tellShown(id, true), {discard: true}),
      )
      yield* listenForDevtools().pipe(
        Stream.runForEach((change) => SubscriptionRef.update(announced, change)),
        Effect.forkScoped({startImmediately: true}),
      )

      const answerPresent = Effect.gen(function* () {
        const current = yield* SubscriptionRef.get(state)
        const present = yield* SubscriptionRef.get(announced)
        yield* Effect.forEach(
          FlightMachine.DEVTOOLS.filter(
            (id) => findWrapper(present, id) !== undefined && current.buttons[id] !== 'animating',
          ),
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
                const wrapper = findWrapper(yield* SubscriptionRef.get(announced), action.id)
                const from = wrapper === undefined ? undefined : readStartRect(wrapper)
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
            return Effect.sync(() =>
              untrack(saved)?.update((draft) => {
                draft.buttons[action.id] = action.saved
              }),
            )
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
