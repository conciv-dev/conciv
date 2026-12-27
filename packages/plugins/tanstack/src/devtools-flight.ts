import {createMemo, createSignal, onCleanup, untrack, type Accessor} from 'solid-js'
import {createEventListener} from '@solid-primitives/event-listener'
import {z} from 'zod'
import {createKeyed, type Context, type IconName, type PanelState} from '@conciv/frontend-plugin-api'
import {REDUCED_MOTION_QUERY} from '@internal/uno-preset/media'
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

function listenForWrappers(name: string, apply: (wrapper: Wrapper) => void): void {
  createEventListener<Record<string, Event>>(window, name, (event) => {
    const detail = Announce.safeParse(readDetail(event))
    if (detail.success) apply(detail.data)
  })
}

function tellShown(devtool: Devtool, shown: boolean): void {
  window.dispatchEvent(new CustomEvent<DevtoolsShown>(DEVTOOLS_SHOWN_EVENT, {detail: {devtool, shown}}))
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
  const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches
  return FlightMachine.DEVTOOLS.map((id): FlightMachine.Event => {
    if (findWrapper(present, id) === undefined) return {type: 'lost', id}
    return TABS[id].some((tab) => isShown(tabs[tab])) ? {type: 'ready', id, reduced} : {type: 'closed', id}
  })
}

export type DevtoolsFlight = {
  readonly state: Accessor<FlightMachine.State>
  readonly announced: Accessor<Announced>
  readonly send: (event: FlightMachine.Event) => void
}

export function addDevtoolsFlight(ctx: Context, targets: FlightTargets, logo: IconName): DevtoolsFlight {
  const [state, setState] = createSignal(FlightMachine.initial)
  const [announced, setAnnounced] = createSignal<Announced>([])
  const flights = new Map<Devtool, AbortController>()
  let disposed = false

  const tabState = (tab: Tab): PanelState => {
    const session = ctx.sessions.attached()
    return session === undefined ? 'closed' : ctx.layout.state(`${ctx.id}:${tab}-devtools`, session)
  }
  const listedTabs = (id: Devtool): readonly Tab[] => {
    const listed = TABS[id].filter((tab) => isShown(tabState(tab)))
    return listed.length > 0 ? listed : TABS[id]
  }
  const fly = addFliers(ctx, targets)
  const saved = ctx.storage.store('devtools-buttons', {
    schema: SavedButtons,
    initial: {buttons: FlightMachine.unseen},
    scope: 'server',
  })
  const storedButtons = createMemo(() => (saved.ready() ? saved.value?.buttons : undefined))

  listenForWrappers(DEVTOOLS_ANNOUNCE_EVENT, (wrapper) => setAnnounced((present) => addWrapper(present, wrapper)))
  listenForWrappers(DEVTOOLS_GONE_EVENT, (wrapper) => setAnnounced((present) => withoutWrapper(present, wrapper)))
  window.dispatchEvent(new CustomEvent(DEVTOOLS_ASK_EVENT))

  const answerPresent = (): void => {
    const current = untrack(state)
    const present = untrack(announced)
    FlightMachine.DEVTOOLS.filter(
      (id) => findWrapper(present, id) !== undefined && current.buttons[id] !== 'animating',
    ).forEach((id) => tellShown(id, !FlightMachine.isHiding(current.buttons[id])))
  }

  const flyButton = (id: Devtool): void => {
    flights.get(id)?.abort()
    const controller = new AbortController()
    flights.set(id, controller)
    const wrapper = findWrapper(untrack(announced), id)
    const from = wrapper === undefined ? undefined : readStartRect(wrapper)
    tellShown(id, false)
    void fly(id, listedTabs(id), from, controller.signal).then(
      () => {
        if (flights.get(id) === controller) flights.delete(id)
        if (!controller.signal.aborted) dispatch({type: 'landed', id})
      },
      (error: unknown) => {
        if (flights.get(id) === controller) flights.delete(id)
        ctx.log.error({message: 'a devtools flight failed', action: 'tanstack', devtool: id, error})
      },
    )
  }

  const perform = (action: FlightMachine.Action): void => {
    switch (action.type) {
      case 'fly':
        return flyButton(action.id)
      case 'cancel':
        return flights.get(action.id)?.abort()
      case 'hide':
      case 'show':
        return tellShown(action.id, action.type === 'show')
      case 'toast':
        return showMovedToast(ctx, logo, action.id, listedTabs(action.id), () =>
          dispatch({type: 'show', id: action.id}),
        )
      case 'persist':
        return saved.update((draft) => {
          draft.buttons[action.id] = action.saved
        })
    }
  }

  const dispatch = (event: FlightMachine.Event): void => {
    if (disposed) return
    const previous = untrack(state)
    const step = FlightMachine.transitionFlight(previous, event)

    if (step.state !== previous) setState(step.state)
    for (const action of step.effects) {
      try {
        perform(action)
      } catch (error) {
        ctx.log.error({message: 'a devtools flight action failed', action: 'tanstack', effect: action.type, error})
      }
    }
    if (event.type === 'loaded') answerPresent()
  }

  const inputs = createMemo(() => {
    const buttons = storedButtons()

    if (buttons === undefined) return undefined
    return {buttons, present: announced(), tabs: {router: tabState('router'), query: tabState('query')}}
  })

  createKeyed(inputs, ({buttons, present, tabs}) => {
    dispatch({type: 'loaded', buttons})
    for (const event of readPageEvents(present, tabs)) dispatch(event)
  })

  onCleanup(() => {
    disposed = true
    flights.forEach((controller) => controller.abort())
    flights.clear()
    FlightMachine.DEVTOOLS.forEach((id) => tellShown(id, true))
  })

  return {state, announced, send: dispatch}
}
