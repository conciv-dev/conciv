import {createMemo, createSignal, onCleanup, type Accessor} from 'solid-js'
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

function listenForDevtools(change: (update: (announced: Announced) => Announced) => void): () => void {
  const listening = new AbortController()
  const announce = (event: Event) => {
    const detail = Announce.safeParse(readDetail(event))
    if (detail.success) change((announced) => addWrapper(announced, detail.data))
  }
  const gone = (event: Event) => {
    const detail = Announce.safeParse(readDetail(event))
    if (detail.success) change((announced) => withoutWrapper(announced, detail.data))
  }
  window.addEventListener(DEVTOOLS_ANNOUNCE_EVENT, announce, {signal: listening.signal})
  window.addEventListener(DEVTOOLS_GONE_EVENT, gone, {signal: listening.signal})
  window.dispatchEvent(new CustomEvent(DEVTOOLS_ASK_EVENT))
  return () => listening.abort()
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
  const machine = {state: FlightMachine.initial}
  const waiting: {inbox: FlightMachine.Event[] | null; page: readonly FlightMachine.Event[]} = {inbox: [], page: []}
  const queue: {events: FlightMachine.Event[]; running: boolean} = {events: [], running: false}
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

  const answerPresent = () => {
    const current = machine.state
    const present = announced()
    FlightMachine.DEVTOOLS.filter(
      (id) => findWrapper(present, id) !== undefined && current.buttons[id] !== 'animating',
    ).forEach((id) => tellShown(id, !FlightMachine.isHiding(current.buttons[id])))
  }

  const startFlight = (id: Devtool) => {
    flights.get(id)?.abort()
    const flight = new AbortController()
    flights.set(id, flight)
    const wrapper = findWrapper(announced(), id)
    const from = wrapper === undefined ? undefined : readStartRect(wrapper)
    tellShown(id, false)
    const ended = () => {
      if (flights.get(id) === flight) flights.delete(id)
    }
    void fly(id, listedTabs(id), from, flight.signal).then(() => {
      ended()
      if (!flight.signal.aborted) dispatch({type: 'landed', id})
    }, ended)
  }

  const cancelFlight = (id: Devtool) => {
    flights.get(id)?.abort()
    flights.delete(id)
  }

  const perform = (action: FlightMachine.Action) => {
    switch (action.type) {
      case 'fly':
        return startFlight(action.id)
      case 'cancel':
        return cancelFlight(action.id)
      case 'hide':
      case 'show':
        return tellShown(action.id, action.type === 'show')
      case 'toast':
        return showMovedToast(ctx, logo, action.id, listedTabs(action.id), () => send({type: 'show', id: action.id}))
      case 'persist':
        return saved.update((draft) => {
          draft.buttons[action.id] = action.saved
        })
    }
  }

  const step = (event: FlightMachine.Event) => {
    const next = FlightMachine.transitionFlight(machine.state, event)
    machine.state = next.state
    setState(next.state)
    for (const action of next.effects) {
      try {
        perform(action)
      } catch (cause) {
        ctx.log.error({message: 'tanstack: a devtools flight action failed', action: action.type, cause})
      }
    }
    if (event.type === 'loaded') answerPresent()
  }

  const dispatch = (event: FlightMachine.Event) => {
    queue.events.push(event)
    if (queue.running) return
    queue.running = true
    try {
      for (let next = queue.events.shift(); next !== undefined; next = queue.events.shift()) step(next)
    } finally {
      queue.running = false
    }
  }

  const send = (event: FlightMachine.Event) => {
    if (waiting.inbox === null) dispatch(event)
    else waiting.inbox.push(event)
  }

  const stopListening = listenForDevtools((change) => setAnnounced(change))
  onCleanup(() => {
    stopListening()
    FlightMachine.DEVTOOLS.forEach((id) => tellShown(id, true))
    flights.forEach((flight) => flight.abort())
  })

  const pageEvents = createMemo(() =>
    readPageEvents(announced(), {router: tabState('router'), query: tabState('query')}),
  )
  const started = createMemo((before: boolean) => before || storedButtons() !== undefined, false)
  createKeyed(storedButtons, (buttons) => {
    dispatch({type: 'loaded', buttons})
    waiting.page.forEach(dispatch)
  })
  createKeyed(started, () => {
    createKeyed(announced, answerPresent)
    createKeyed(pageEvents, (events) => {
      waiting.page = events
      events.forEach(dispatch)
    })
    const inbox = waiting.inbox ?? []
    waiting.inbox = null
    inbox.forEach(dispatch)
  })
  return {state, announced, send}
}
