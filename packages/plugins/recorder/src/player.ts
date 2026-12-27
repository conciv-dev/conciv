import {onCleanup, untrack} from 'solid-js'
import {createEventListener} from '@solid-primitives/event-listener'
import {z} from 'zod'
import type {eventWithTime} from '@rrweb/types'
import themeCss from './assets/player-theme.css?inline'
import {PHONE_WIDTH} from '@internal/uno-preset/panel'
import type Player from 'rrweb-player'
import {RrwebEventSchema, type RrwebEvent} from './rpc.js'
import type {ReplaySource} from './player-follow.js'
import {makeMachineDriver} from './browser-driver.js'
import {RecorderPlayerMachine, type Playback} from './player-machine.js'

const playerEvent = z.custom<eventWithTime>()
const playerEvents = z.array(playerEvent)

function detachEvents(events: RrwebEvent[]): RrwebEvent[] {
  return z.array(RrwebEventSchema).parse(JSON.parse(JSON.stringify(events)))
}
const metaSize = z.object({width: z.number(), height: z.number()})
const controllerTime = z.object({payload: z.number()})

const PHONE_PLAYER_CSS = `@container (max-width: ${PHONE_WIDTH}) {
  .rr-timeline {
    padding: 0 10px;
    gap: 6px;
  }

  .rr-controller__btns {
    gap: 0;
  }
}`

const FALLBACK_WIDTH = 620
const FALLBACK_ASPECT = 0.62
const PLAYER_CONTROLLER_HEIGHT = 80
const MIN_FRAME_HEIGHT = 120
const MIN_PLAYER_WIDTH = 80

function recordedAspect(events: RrwebEvent[]): number {
  const parsed = metaSize.safeParse(events.find((event) => event.type === 4)?.data)
  if (!parsed.success || parsed.data.width <= 0) return FALLBACK_ASPECT
  return parsed.data.height / parsed.data.width
}

function playerSize(container: HTMLDivElement, aspect: number): {width: number; height: number} {
  const availableWidth = container.clientWidth || FALLBACK_WIDTH
  const availableHeight = container.clientHeight || Math.round(availableWidth * aspect) + PLAYER_CONTROLLER_HEIGHT
  const frameBudget = Math.max(availableHeight - PLAYER_CONTROLLER_HEIGHT, MIN_FRAME_HEIGHT)
  const width = Math.min(availableWidth, Math.round(frameBudget / aspect))
  return {width, height: Math.round(width * aspect)}
}

function styleScope(container: HTMLDivElement): Document | ShadowRoot {
  const root = container.getRootNode()
  return root instanceof ShadowRoot ? root : document
}

function demoteInjectedStyles(scope: Document | ShadowRoot, known: readonly Element[]): void {
  for (const injected of scope.querySelectorAll('style')) {
    if (known.includes(injected)) continue
    injected.textContent = `@layer rrweb {\n${injected.textContent ?? ''}\n}`
  }
}

export type PlayerKit = {Player: typeof Player; css: string}

export function loadPlayerKit(): Promise<PlayerKit> {
  return Promise.all([
    import('rrweb-player'),
    import('rrweb-player/dist/style.css?inline'),
    import('rrweb/dist/style.css?inline'),
  ]).then(([player, playerStyles, rrwebStyles]) => ({
    Player: player.default,
    css: `@layer rrweb {\n${rrwebStyles.default}\n${playerStyles.default}\n}\n${themeCss}\n${PHONE_PLAYER_CSS}`,
  }))
}

function knownStyles(container: HTMLDivElement): {scope: Document | ShadowRoot; known: readonly Element[]} {
  const scope = styleScope(container)
  return {scope, known: [...scope.querySelectorAll('style')]}
}

function whenConnected(container: HTMLDivElement, mounted: () => void): void {
  let frame: number | undefined
  const check = (): void => {
    frame = undefined
    if (container.isConnected) return mounted()
    frame = requestAnimationFrame(check)
  }
  check()
  onCleanup(() => {
    if (frame !== undefined) cancelAnimationFrame(frame)
  })
}

function followContainerSize(
  container: HTMLDivElement,
  aspect: () => number,
  resize: (size: {width: number; height: number}) => void,
): void {
  let frame: number | undefined
  const measure = (): void => {
    frame = undefined
    if (document.fullscreenElement) return
    const size = playerSize(container, aspect())
    if (size.width >= MIN_PLAYER_WIDTH) resize(size)
  }
  const observer = new ResizeObserver(() => {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = requestAnimationFrame(measure)
  })
  observer.observe(container)
  onCleanup(() => {
    observer.disconnect()
    if (frame !== undefined) cancelAnimationFrame(frame)
  })
}

function followSizeInto(container: HTMLDivElement, aspect: () => number, player: () => Player | undefined): void {
  followContainerSize(container, aspect, (size) => {
    player()?.$set(size)
    player()?.triggerResize()
  })
}

const SCRUB_STEP_MS = 5000

const scrubStep = z.union([z.literal('ArrowLeft'), z.literal('ArrowRight')])
const SCRUB_DELTA_MS = {ArrowLeft: -SCRUB_STEP_MS, ArrowRight: SCRUB_STEP_MS}

function enhanceControllerAccess(container: HTMLDivElement, player: Player): void {
  const buttons = container.querySelectorAll('.rr-controller__btns > button')
  buttons[0]?.setAttribute('aria-label', 'Toggle playback')
  if (buttons.length > 1) buttons[buttons.length - 1]?.setAttribute('aria-label', 'Toggle fullscreen')
  const progress = container.querySelector('.rr-progress')
  if (!(progress instanceof HTMLElement)) return
  progress.setAttribute('role', 'slider')
  progress.setAttribute('aria-label', 'Timeline')
  progress.setAttribute('aria-valuemin', '0')
  progress.tabIndex = 0
  let current = 0
  const announcePosition = (): void => {
    progress.setAttribute('aria-valuemax', String(Math.round(player.getMetaData().totalTime)))
    progress.setAttribute('aria-valuenow', String(Math.round(current)))
  }
  player.getReplayer().service.subscribe(announcePosition)
  player.addEventListener('ui-update-current-time', (payload) => {
    const parsed = controllerTime.safeParse(payload)
    if (parsed.success) current = parsed.data.payload
    announcePosition()
  })
  createEventListener(
    container,
    'keydown',
    (event) => {
      if (!(event.target instanceof Node) || !progress.contains(event.target)) return
      const key = scrubStep.safeParse(event.key)
      if (!key.success) return
      event.preventDefault()
      event.stopPropagation()
      const total = player.getMetaData().totalTime
      player.goto(Math.min(Math.max(current + SCRUB_DELTA_MS[key.data], 0), total))
    },
    {capture: true},
  )
}

function readPlayback(player: Player | undefined): Playback {
  const replayer = player?.getReplayer()
  if (!replayer) return {playing: false, currentTime: 0}
  return {playing: replayer.service.state.matches('playing'), currentTime: replayer.getCurrentTime()}
}

function buildPlayer(
  kit: PlayerKit,
  container: HTMLDivElement,
  events: RrwebEvent[],
  props: {readonly liveMode: boolean},
): Player {
  const {scope, known} = knownStyles(container)
  const player = new kit.Player({
    target: container,
    props: {
      ...playerSize(container, recordedAspect(events)),
      events: playerEvents.parse(events),
      autoPlay: false,
      triggerFocus: false,
      ...(props.liveMode ? {liveMode: true, showController: true, skipInactive: false} : {}),
    },
  })
  demoteInjectedStyles(scope, known)
  enhanceControllerAccess(container, player)
  return player
}

export function streamPlayer(
  kit: PlayerKit,
  container: HTMLDivElement,
  initial: ReplaySource,
  hooks: {
    readonly follow: (cursor: number, onFresh: (fresh: ReplaySource) => void, signal: AbortSignal) => void
    readonly onLive: (live: boolean) => void
    readonly setGoLive: (goLive: () => void) => void
  },
): void {
  const buffer = detachEvents(initial.events)
  let view: Player | undefined

  const append = (events: readonly RrwebEvent[], to: 'buffer' | 'edge' | 'player'): void => {
    buffer.push(...events)
    const player = view
    if (!player || to === 'buffer') return
    for (const event of events) {
      const parsed = playerEvent.parse(event)
      if (to === 'edge') player.getReplayer().addEvent(parsed)
      else player.addEvent(parsed)
    }
  }
  const observe = (): void => driver.dispatch({type: 'observed', playback: readPlayback(view)})
  const build = (): void => {
    const player = buildPlayer(kit, container, buffer, {liveMode: true})
    player.addEventListener('ui-update-player-state', observe)
    player.addEventListener('ui-update-current-time', observe)
    player.getReplayer().on('event-cast', observe)
    view = player
  }

  const driver = makeMachineDriver({
    initial: RecorderPlayerMachine.initialPlayer(buffer, initial.cursor),
    transition: RecorderPlayerMachine.transitionPlayer,
    run: (command: RecorderPlayerMachine.PlayerEffect) => {
      if (command.type === 'announce') return hooks.onLive(command.live)
      if (command.type === 'destroy') return view?.$destroy()
      if (command.type === 'seek') return view?.goto(command.offset, true)
      if (command.type === 'build') return build()
      append(command.events, command.to)
    },
  })

  onCleanup(() => driver.dispatch({type: 'disposed'}))
  hooks.setGoLive(() => driver.dispatch({type: 'go-live'}))
  followSizeInto(
    container,
    () => recordedAspect(buffer),
    () => view,
  )
  whenConnected(container, () => driver.dispatch({type: 'connected'}))

  const following = new AbortController()
  onCleanup(() => following.abort())
  hooks.follow(
    untrack(() => driver.state().cursor),
    (fresh) =>
      driver.dispatch({
        type: 'arrived',
        events: fresh.events,
        cursor: fresh.cursor,
        playback: readPlayback(view),
      }),
    following.signal,
  )
}

export function mountPlayer(kit: PlayerKit, container: HTMLDivElement, events: RrwebEvent[]): void {
  const detached = detachEvents(events)
  let view: Player | undefined

  onCleanup(() => view?.$destroy())
  followSizeInto(
    container,
    () => recordedAspect(detached),
    () => view,
  )
  whenConnected(container, () => void (view = buildPlayer(kit, container, detached, {liveMode: false})))
}
