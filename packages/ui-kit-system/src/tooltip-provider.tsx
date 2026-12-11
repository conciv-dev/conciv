import {
  createContext,
  createMemo,
  createUniqueId,
  mergeProps,
  onMount,
  Show,
  untrack,
  useContext,
  type Accessor,
  type ComponentProps,
  type JSX,
} from 'solid-js'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {Tooltip as Ark, type UseTooltipProps, type UseTooltipReturn} from '@ark-ui/solid/tooltip'
import {useEnvironmentContext, type UseEnvironmentContext} from '@ark-ui/solid/environment'
import {makeEventListener} from '@solid-primitives/event-listener'
import {ReactiveMap} from '@solid-primitives/map'
import {createTimer} from '@solid-primitives/timer'
import * as tooltip from '@zag-js/tooltip'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {CapText} from './cap-text.js'
import {LayerPortal} from './layer-portal.js'
import {prefersReducedMotion} from './motion.js'
import {activeElementIn, isDocument, isShadowRoot} from './realm.js'
import {popIn, sideFromPlacement} from './tooltip-motion.js'

export type TooltipRootProps = ComponentProps<typeof Ark.Root>
export type TooltipContentProps = ComponentProps<typeof Ark.Content>
export type TooltipApi = ReturnType<UseTooltipReturn>

export type TooltipMember = {key: string; props: TooltipRootProps}

export type TooltipProviderProps = {
  openDelay?: number
  warmWindow?: number
  travel?: number
  lean?: number
  fuse?: boolean
  children: JSX.Element
}

export type TooltipProviderApi = {
  api: Accessor<TooltipApi>
  join: (member: TooltipMember) => void
  leave: (key: string) => void
  present: (options: {key: string; content: TooltipContentProps | undefined}) => void
  show: (value: string) => void
}

type Entrance = 'cold' | 'warm' | 'instant'

type Hold = {phase: 'idle' | 'holding' | 'held'; id: string; value: string; x: number; y: number; pointerId: number}

type ProviderState = {
  triggerValue: string | null
  warm: boolean
  shown: string | null
  entrance: Entrance
  hold: Hold
}

type Registry = {
  config: typeof DEFAULTS
  id: string
  environment: Accessor<UseEnvironmentContext>
  members: ReactiveMap<string, TooltipMember>
  contents: ReactiveMap<string, TooltipContentProps>
  state: ProviderState
  setState: SetStoreFunction<ProviderState>
}

type Provider = Registry & {send: tooltip.Service['send']; api: Accessor<TooltipApi>}

type RootEvents = {
  pointerdown: PointerEvent
  pointermove: PointerEvent
  pointerover: PointerEvent
  pointerup: PointerEvent
  pointercancel: PointerEvent
  contextmenu: MouseEvent
  touchend: TouchEvent
}

type FoundTrigger = {value: string; member: TooltipMember}

const SEPARATOR = ':'
const CLOSE_DELAY = 80
const LONG_PRESS = 500
const HOLD_SLOP = 10
const POSITIONING = {strategy: 'fixed', placement: 'top', gutter: 6} as const
const DEFAULTS = {openDelay: 400, warmWindow: 300, travel: 320, lean: 0, fuse: false}

const POSITIONER = 'z-2147483647 pointer-events-none'
const BOX =
  'relative flex items-center rounded-lg bg-base color-base pad-tooltip text-chat-base font-medium leading-tight tracking-chat-tight shadow-tooltip focus-visible:outline-none'
const TEXT = 'flex shrink-0 items-center justify-center w-max max-w-56 text-center'
const ARROW = 'tooltip-arrow'
const ARROW_TIP = 'block size-full rotate-45 rounded-xs bg-base'

const ProviderContext = createContext<TooltipProviderApi>()

export function useTooltipProvider(): TooltipProviderApi | undefined {
  return useContext(ProviderContext)
}

export function memberValue(options: {key: string; value: string | undefined}): string {
  return options.value === undefined ? options.key : `${options.key}${SEPARATOR}${options.value}`
}

export function ownsValue(options: {key: string; value: string | null}): boolean {
  const {key, value} = options
  return value !== null && (value === key || value.startsWith(`${key}${SEPARATOR}`))
}

export function readSubValue(options: {key: string; value: string | null}): string | null {
  const {key, value} = options
  if (value === null || !value.startsWith(`${key}${SEPARATOR}`)) return null
  return value.slice(key.length + SEPARATOR.length)
}

export function TooltipProvider(props: TooltipProviderProps): JSX.Element {
  const provider = createProvider(props)
  onMount(() => listenToTriggers(provider))
  return (
    <ProviderContext.Provider value={exposeProvider(provider)}>
      {props.children}
      <LayerPortal>
        <Ark.RootProvider value={provider.api} lazyMount unmountOnExit>
          <Show when={activeContent(provider)}>
            {(content) => <Label content={content()} onMount={(element) => mountLabel(provider, element)} />}
          </Show>
        </Ark.RootProvider>
      </LayerPortal>
      <Show when={provider.state.warm}>
        <Timer delay={provider.config.warmWindow} onDone={() => provider.setState('warm', false)} />
      </Show>
      <Show when={provider.state.hold.phase === 'holding' && provider.state.hold.id} keyed>
        <Timer delay={LONG_PRESS} onDone={() => fireHold(provider)} />
      </Show>
    </ProviderContext.Provider>
  )
}

function createProvider(props: TooltipProviderProps): Provider {
  const [state, setState] = createStore<ProviderState>({
    triggerValue: null,
    warm: false,
    shown: null,
    entrance: 'cold',
    hold: {phase: 'idle', id: '', value: '', x: 0, y: 0, pointerId: -1},
  })
  const config = mergeProps(DEFAULTS, props)
  const environment = useEnvironmentContext()
  const registry: Registry = {
    config,
    id: `tooltip-${createUniqueId()}`,
    environment,
    members: new ReactiveMap(),
    contents: new ReactiveMap(),
    state,
    setState,
  }
  const machine = mergeProps(() => machineProps(registry), {
    onOpenChange: (details: tooltip.OpenChangeDetails, change?: ChangeDetails) =>
      onOpenChange(provider, {details, change}),
    onTriggerValueChange: (details: tooltip.TriggerValueChangeDetails) => onTriggerValueChange(provider, details),
  })
  const service = useMachine({
    machine: tooltip,
    props: machine,
    agent: {shown: () => false},
  })
  const api = createMemo(() => tooltip.connect(service, service.normalize))
  const provider: Provider = {...registry, send: service.send, api}
  return provider
}

function machineProps(registry: Registry): UseTooltipProps {
  const member = activeMember(registry)?.props
  return {
    id: registry.id,
    ids: {trigger: (value) => triggerId(registry, value)},
    openDelay: registry.state.warm || prefersReducedMotion() ? 0 : (member?.openDelay ?? registry.config.openDelay),
    closeDelay: member?.closeDelay ?? CLOSE_DELAY,
    interactive: member?.interactive,
    closeOnClick: member?.closeOnClick,
    closeOnPointerDown: member?.closeOnPointerDown,
    closeOnEscape: member?.closeOnEscape,
    closeOnScroll: member?.closeOnScroll ?? false,
    'aria-label': member?.['aria-label'],
    positioning: {...POSITIONING, ...member?.positioning},
  }
}

function exposeProvider(provider: Provider): TooltipProviderApi {
  return {
    api: provider.api,
    show: (value) => show(provider, value),
    join: (member) => untrack(() => join(provider, member)),
    leave: (key) => leave(provider, key),
    present: ({key, content}) => {
      if (content === undefined) provider.contents.delete(key)
      else provider.contents.set(key, content)
    },
  }
}

function onOpenChange(provider: Provider, request: {details: tooltip.OpenChangeDetails; change?: ChangeDetails}): void {
  const {open} = request.details
  const member = activeMember(provider)
  if (member !== undefined && isRefused(member, request.details)) {
    request.change?.cancel()
    if (!member.props.disabled) announce(provider, {key: member.key, open})
    return
  }
  if (open) provider.setState({entrance: readEntrance(provider), warm: false})
  else if (provider.api().open && provider.config.warmWindow > 0) provider.setState('warm', true)
  moveShown(provider, open ? (member?.key ?? null) : null)
}

function onTriggerValueChange(provider: Provider, details: tooltip.TriggerValueChangeDetails): void {
  provider.setState('triggerValue', details.value)
  const member = activeMember(provider)
  member?.props.onTriggerValueChange?.({
    value: readSubValue({key: member.key, value: details.value}),
    triggerElement: details.triggerElement,
  })
  if (provider.state.shown === null) return
  if (member !== undefined && isRefused(member, {open: true})) refuseSwitch(provider, member)
  else moveShown(provider, member?.key ?? null)
}

function refuseSwitch(provider: Provider, member: TooltipMember): void {
  moveShown(provider, null)
  if (!member.props.disabled) announce(provider, {key: member.key, open: true})
  provider.api().setOpen(false)
}

function show(provider: Provider, value: string): void {
  const api = provider.api()
  if (api.open && api.triggerValue !== value) api.setTriggerValue(value)
  else provider.send({type: 'open', value, replaces: 'open'})
}

function join(provider: Provider, member: TooltipMember): void {
  const previous = provider.members.get(member.key)
  provider.members.set(member.key, member)
  if (previous === undefined) return
  const shown = provider.state.shown === member.key
  const {open, disabled} = member.props
  if (open !== undefined && open !== previous.props.open && open !== shown) {
    if (open) show(provider, member.key)
    else provider.api().setOpen(false)
  }
  if (disabled && !previous.props.disabled && shown) provider.api().setOpen(false)
}

function leave(provider: Provider, key: string): void {
  provider.members.delete(key)
  if (!ownsValue({key, value: provider.state.triggerValue})) return
  provider.send({type: 'pointer.leave'})
  provider.send({type: 'close', replaces: 'open'})
}

function isRefused(member: TooltipMember, request: tooltip.OpenChangeDetails): boolean {
  const {props} = member
  return (request.open && props.disabled === true) || (props.open !== undefined && props.open !== request.open)
}

function announce(provider: Provider, change: {key: string | null; open: boolean}): void {
  const member = change.key === null ? undefined : provider.members.get(change.key)
  if (member === undefined || member.props.open === change.open) return
  member.props.onOpenChange?.({open: change.open})
}

function moveShown(provider: Provider, key: string | null): void {
  const shown = provider.state.shown
  if (shown === key) return
  provider.setState('shown', key)
  announce(provider, {key: shown, open: false})
  announce(provider, {key, open: true})
}

function readEntrance(provider: Provider): Entrance {
  if (provider.state.warm) return 'warm'
  const element = triggerElement(provider, provider.state.triggerValue)
  const focused = activeElementIn(provider.environment().getRootNode())
  const instant = element !== null && focused !== null && element.contains(focused) && focused.matches(':focus-visible')
  return instant ? 'instant' : 'cold'
}

function activeMember(registry: Registry): TooltipMember | undefined {
  const value = registry.state.triggerValue
  if (value === null) return undefined
  const at = value.indexOf(SEPARATOR)
  return registry.members.get(at === -1 ? value : value.slice(0, at))
}

function activeContent(provider: Provider): TooltipContentProps | undefined {
  const member = activeMember(provider)
  return member === undefined ? undefined : provider.contents.get(member.key)
}

function triggerId(registry: Registry, value: string | undefined): string {
  if (value === undefined) return `${registry.id}-trigger`
  const member = [...registry.members.values()].find((each) => ownsValue({key: each.key, value}))
  const given = member?.props.ids?.trigger
  const sub = member ? readSubValue({key: member.key, value}) : null
  if (typeof given === 'function') return given(sub ?? undefined)
  if (typeof given === 'string' && sub === null) return given
  return `${registry.id}-trigger-${value}`
}

function triggerElement(provider: Provider, value: string | null): HTMLElement | null {
  const root = provider.environment().getRootNode()
  if (value === null || (!isDocument(root) && !isShadowRoot(root))) return null
  return root.getElementById(triggerId(provider, value))
}

function listenToTriggers(provider: Provider): void {
  const root = provider.environment().getRootNode()
  if (!isDocument(root) && !isShadowRoot(root)) return
  const capture = {capture: true}
  makeEventListener<RootEvents, 'pointerdown'>(root, 'pointerdown', (event) => pressTrigger(provider, event), capture)
  makeEventListener<RootEvents, 'pointermove'>(root, 'pointermove', (event) => movePointer(provider, event), capture)
  makeEventListener<RootEvents, 'pointerover'>(root, 'pointerover', (event) => blockHover(provider, event), capture)
  makeEventListener<RootEvents, 'pointerup'>(root, 'pointerup', () => releaseHold(provider), capture)
  makeEventListener<RootEvents, 'pointercancel'>(root, 'pointercancel', () => releaseHold(provider), capture)
  makeEventListener<RootEvents, 'contextmenu'>(root, 'contextmenu', (event) => keepHoldMenu(provider, event), capture)
  makeEventListener<RootEvents, 'touchend'>(root, 'touchend', (event) => endHeldTouch(provider, event), capture)
  const page = provider.environment().getDocument()
  makeEventListener(page, 'visibilitychange', () => {
    if (page.visibilityState === 'hidden') provider.api().setOpen(false)
  })
}

function pressTrigger(provider: Provider, event: PointerEvent): void {
  const api = provider.api()
  const found = findTrigger(provider, event)
  if (api.open && found?.value !== api.triggerValue) api.setOpen(false)
  provider.setState('hold', 'phase', 'idle')
  if (found === undefined || found.member.props.disabled) return
  if (!api.open && closesOnPress(found.member)) api.setOpen(false)
  if (event.pointerType === 'mouse') return
  provider.setState('hold', {
    phase: 'holding',
    id: createUniqueId(),
    value: found.value,
    x: event.clientX,
    y: event.clientY,
    pointerId: event.pointerId,
  })
}

function movePointer(provider: Provider, event: PointerEvent): void {
  const hold = provider.state.hold
  const moved = Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > HOLD_SLOP
  if (hold.phase === 'holding' && hold.pointerId === event.pointerId && moved) releaseHold(provider)
  blockHover(provider, event)
}

function blockHover(provider: Provider, event: PointerEvent): void {
  const found = findTrigger(provider, event)
  if (found === undefined) return
  if (found.member.props.disabled || (event.buttons !== 0 && closesOnPress(found.member))) event.preventDefault()
}

function releaseHold(provider: Provider): void {
  if (provider.state.hold.phase === 'holding') provider.setState('hold', 'phase', 'idle')
}

function keepHoldMenu(provider: Provider, event: MouseEvent): void {
  if (provider.state.hold.phase === 'holding') event.preventDefault()
}

function endHeldTouch(provider: Provider, event: TouchEvent): void {
  if (provider.state.hold.phase !== 'held') return
  event.preventDefault()
  provider.setState('hold', 'phase', 'idle')
}

function fireHold(provider: Provider): void {
  const value = provider.state.hold.value
  provider.setState('hold', 'phase', 'held')
  show(provider, value)
}

function findTrigger(provider: Provider, event: Event): FoundTrigger | undefined {
  const target = event.target
  if (!(target instanceof provider.environment().getWindow().Element)) return undefined
  const element = target.closest(`[data-ownedby~="${CSS.escape(provider.id)}"]`)
  if (element === null) return undefined
  const sub = element.getAttribute('data-value') ?? undefined
  return [...provider.members.values()]
    .map((member) => ({value: memberValue({key: member.key, value: sub}), member}))
    .find((found) => triggerId(provider, found.value) === element.id)
}

function closesOnPress(member: TooltipMember): boolean {
  return member.props.closeOnPointerDown ?? member.props.closeOnClick ?? true
}

function mountLabel(provider: Provider, element: HTMLDivElement): void {
  const content = activeContent(provider)
  const placement = element.dataset.placement ?? activeMember(provider)?.props.positioning?.placement
  if (provider.state.entrance === 'cold') popIn({element, side: sideFromPlacement(placement)})
  if (typeof content?.ref === 'function') content.ref(element)
}

function Label(props: {content: TooltipContentProps; onMount: (element: HTMLDivElement) => void}): JSX.Element {
  return (
    <Ark.Positioner class={POSITIONER}>
      <Ark.Content class={BOX} ref={(element) => props.onMount(element)}>
        <span class={`${TEXT}  ${props.content.class ?? ''}`}>
          <CapText>{props.content.children}</CapText>
        </span>
        <Ark.Arrow class={ARROW}>
          <span class={ARROW_TIP} />
        </Ark.Arrow>
      </Ark.Content>
    </Ark.Positioner>
  )
}

function Timer(props: {delay: number; onDone: () => void}): JSX.Element {
  createTimer(
    () => props.onDone(),
    () => props.delay,
    setTimeout,
  )
  return undefined
}
