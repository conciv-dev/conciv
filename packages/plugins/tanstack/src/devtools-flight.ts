import {Effect, FiberMap, Option, Queue, Ref, Stream, SubscriptionRef} from 'effect'
import {z} from 'zod'
import type {Context, IconName, PanelState} from '@conciv/frontend-plugin-api'
import * as FlightMachine from './devtools-flight-machine.js'
import {presentButtons, readButtonRect, TABS, type FlightTargets, type Tab} from './devtools-detection.js'
import {addFliers} from './devtools-flight-animation.js'
import {mountHideStyle} from './devtools-hide.js'
import {addDevtoolsSettings} from './devtools-settings.js'
import {showMovedToast} from './devtools-toast.js'
import {accessorStream, runInOwnerScope} from './solid-runtime.js'

type Devtool = FlightMachine.Devtool

const Stored = z.record(z.enum(FlightMachine.DEVTOOLS), z.enum(FlightMachine.SAVED))

function isShown(state: PanelState): boolean {
  return state === 'open' || state === 'visible'
}

function readPageEvents(
  present: readonly Devtool[],
  tabs: Readonly<Record<Tab, PanelState>>,
): readonly FlightMachine.Event[] {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return FlightMachine.DEVTOOLS.map((id): FlightMachine.Event => {
    if (!present.includes(id)) return {type: 'lost', id}
    return TABS[id].some((tab) => isShown(tabs[tab])) ? {type: 'ready', id, reduced} : {type: 'closed', id}
  })
}

export function addDevtoolsFlight(ctx: Context, targets: FlightTargets, logo: IconName): void {
  const store = ctx.storage.store('devtools-flight', {
    schema: Stored,
    initial: FlightMachine.unseen,
    scope: 'project',
  })
  const state = Effect.runSync(SubscriptionRef.make(FlightMachine.initial))
  const inbox = Effect.runSync(Queue.unbounded<FlightMachine.Event>())
  const send = (event: FlightMachine.Event) => void Queue.offerUnsafe(inbox, event)
  const tabKey = (tab: Tab) => `${ctx.id}:${tab}-devtools`
  const tabState = (tab: Tab): PanelState => {
    const session = ctx.sessions.attached()
    return session === undefined ? 'closed' : ctx.layout.state(tabKey(tab), session)
  }
  const listedTabs = (id: Devtool): readonly Tab[] => {
    const listed = TABS[id].filter((tab) => isShown(tabState(tab)))
    return listed.length > 0 ? listed : TABS[id]
  }
  const loaded = accessorStream(() => store.value)
  const layout = accessorStream(() => ({router: tabState('router'), query: tabState('query')}))

  addDevtoolsSettings(ctx, logo, targets, state, send)
  const fly = addFliers(ctx, targets)

  runInOwnerScope(
    Effect.gen(function* () {
      const flights = yield* FiberMap.make<Devtool>()
      const applyHideRule = yield* mountHideStyle()

      const perform = (action: FlightMachine.Action, next: FlightMachine.State) => {
        switch (action.type) {
          case 'fly':
            return Effect.suspend(() =>
              FiberMap.run(
                flights,
                action.id,
                fly(action.id, listedTabs(action.id), readButtonRect(action.id)).pipe(
                  Effect.andThen(Queue.offer(inbox, {type: 'landed', id: action.id})),
                ),
              ),
            ).pipe(Effect.asVoid)
          case 'cancel':
            return FiberMap.remove(flights, action.id).pipe(
              Effect.andThen(Queue.offer(inbox, {type: 'landed', id: action.id})),
            )
          case 'hide':
          case 'show':
            return Effect.sync(() => applyHideRule(next))
          case 'toast':
            return Effect.sync(() =>
              showMovedToast(ctx, logo, action.id, listedTabs(action.id), () => send({type: 'show', id: action.id})),
            )
          case 'persist':
            return Effect.sync(() => store.set(action.buttons))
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
        Stream.map((value): FlightMachine.Event => ({type: 'loaded', buttons: value})),
      )
      const first = yield* Stream.runHead(storedEvents)
      if (Option.isNone(first)) return
      yield* dispatch(first.value)
      const page = yield* Ref.make<readonly FlightMachine.Event[]>([])
      const buttons = presentButtons().pipe(
        Stream.tap((present) =>
          SubscriptionRef.update(targets.detected, (detection) => ({...detection, buttons: present})),
        ),
      )
      yield* Stream.mergeAll(
        [
          storedEvents.pipe(
            Stream.mapEffect((event) => Ref.get(page).pipe(Effect.map((events) => [event, ...events]))),
            Stream.flattenIterable,
          ),
          Stream.zipLatestWith(buttons, layout, readPageEvents).pipe(
            Stream.tap((events) => Ref.set(page, events)),
            Stream.flattenIterable,
          ),
          Stream.fromQueue(inbox),
        ],
        {concurrency: 'unbounded'},
      ).pipe(Stream.runForEach(dispatch))
    }),
  )
}
