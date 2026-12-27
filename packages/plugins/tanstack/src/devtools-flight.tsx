import {
  createContext,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
  useContext,
  type Accessor,
  type JSX,
} from 'solid-js'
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
import {addFliers, type FlightTargets} from './devtools-flight-animation.js'
import {addWrapper, findWrapper, withoutWrapper, type Announced, type Wrapper} from './devtools-wrappers.js'
import {showMovedToast} from './devtools-toast.js'
import {tanstackErrors} from './errors/errors.js'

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

  const tabState = (tab: FlightMachine.Tab): PanelState => {
    const session = ctx.sessions.attached()
    return session === undefined ? 'closed' : ctx.layout.state(`${ctx.id}:${tab}-devtools`, session)
  }
  const readTabs = (): FlightMachine.Tabs => ({router: tabState('router'), query: tabState('query')})
  const listedTabs = (id: Devtool): readonly FlightMachine.Tab[] => FlightMachine.listedTabs(id, readTabs())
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

  const settle = (id: Devtool, controller: AbortController, event: FlightMachine.Event): void => {
    if (flights.get(id) === controller) flights.delete(id)
    if (!controller.signal.aborted) dispatch(event)
  }

  const flyButton = (id: Devtool): void => {
    flights.get(id)?.abort()
    const controller = new AbortController()
    flights.set(id, controller)
    const wrapper = findWrapper(untrack(announced), id)
    const from = wrapper === undefined ? undefined : readStartRect(wrapper)
    tellShown(id, false)
    void fly(id, listedTabs(id), from, controller.signal).then(
      () => settle(id, controller, {type: 'landed', id}),
      (error: unknown) => {
        ctx.log.error({message: 'a devtools flight failed', action: 'tanstack', devtool: id, error})
        settle(id, controller, {type: 'flight.failed', id})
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
  }

  const inputs = createMemo(() => {
    const buttons = storedButtons()

    if (buttons === undefined) return undefined
    return {buttons, present: announced(), tabs: readTabs()}
  })

  createKeyed(inputs, ({buttons, present, tabs}) => {
    dispatch({type: 'loaded', buttons})
    dispatch({
      type: 'observed',
      present: FlightMachine.DEVTOOLS.filter((id) => findWrapper(present, id) !== undefined),
      tabs,
      reduced: window.matchMedia(REDUCED_MOTION_QUERY).matches,
    })
  })

  onCleanup(() => {
    disposed = true
    flights.forEach((controller) => controller.abort())
    flights.clear()
    FlightMachine.DEVTOOLS.forEach((id) => tellShown(id, true))
  })

  return {state, announced, send: dispatch}
}

const DevtoolsFlightContext = createContext<DevtoolsFlight>()

export function DevtoolsFlightProvider(props: {
  readonly flight: DevtoolsFlight
  readonly children: JSX.Element
}): JSX.Element {
  const flight = untrack(() => props.flight)

  return <DevtoolsFlightContext.Provider value={flight}>{props.children}</DevtoolsFlightContext.Provider>
}

export function useDevtoolsFlight(): DevtoolsFlight {
  const flight = useContext(DevtoolsFlightContext)

  if (!flight) throw tanstackErrors.FLIGHT_MISSING()
  return flight
}
