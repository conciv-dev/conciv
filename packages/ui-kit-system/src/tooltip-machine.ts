import type {UseEnvironmentContext} from '@ark-ui/solid/environment'
import type {Tooltip as Ark, UseTooltipProps, UseTooltipReturn} from '@ark-ui/solid/tooltip'
import {createEventListener} from '@solid-primitives/event-listener'
import {ReactiveMap} from '@solid-primitives/map'
import {REDUCED_MOTION_QUERY} from '@internal/uno-preset/media'
import {createDebouncer, type SolidDebouncer} from '@tanstack/solid-pacer'
import * as zagTooltip from '@zag-js/tooltip'
import {createMemo, createSelector, createUniqueId, mergeProps, type Accessor, type ComponentProps} from 'solid-js'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {describeAnatomy} from './agent/anatomy.js'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {prefersReducedMotion, sideFromPlacement, type PlacementSide} from './motion.js'
import {swapTravel, type SwapTravel} from './tooltip-motion.js'

export type TooltipRootProps = Pick<
  ComponentProps<typeof Ark.Root>,
  'open' | 'disabled' | 'positioning' | 'openDelay' | 'closeOnClick' | 'closeOnPointerDown' | 'children'
> & {ids?: {trigger?: string}}
export type TooltipApi = ReturnType<UseTooltipReturn>
export type ZagTriggerProps = ReturnType<TooltipApi['getTriggerProps']>
export type TooltipMember = {key: string; props: TooltipRootProps}
export type TooltipTimings = {openDelay: number; warmWindow: number}
export type TooltipGlide = {leavingKey: string | null; travel: SwapTravel}
export type TooltipArming = {element: HTMLElement; delay: number; side: PlacementSide}
export type TooltipEntrance = 'cold' | 'warm' | 'instant'
type TooltipMachineOptions = {timings: TooltipTimings; environment: Accessor<UseEnvironmentContext>}

export type TooltipMachine = {
  api: Accessor<TooltipApi>
  entrance: () => TooltipEntrance
  arming: () => TooltipArming | null
  glide: {current: () => TooltipGlide | null; settle: () => void; endSwap: (leavingKey: string) => void}
  exit: {playing: () => boolean; end: () => void}
  show: {trigger: (key: string) => void; cancel: () => void}
  members: {
    find: (key: string) => TooltipMember | undefined
    join: (member: TooltipMember) => void
    leave: (key: string) => void
  }
  triggers: {remove: (key: string) => void}
  active: {key: () => string | null; isMember: (key: string) => boolean}
}

type TooltipState = {
  activeKey: string | null
  activeTriggerElement: HTMLElement | null
  openKey: string | null
  glide: TooltipGlide | null
  exiting: boolean
  warm: boolean
  entrance: TooltipEntrance
}

type ZagService = zagTooltip.Service & Pick<ReturnType<typeof useMachine>, 'normalize'>

type Zag = {service: ZagService; api: Accessor<TooltipApi>}

type Core = {
  id: string
  timings: TooltipTimings
  environment: Accessor<UseEnvironmentContext>
  members: ReactiveMap<string, TooltipMember>
  state: TooltipState
  setState: SetStoreFunction<TooltipState>
  endWarm: SolidDebouncer<() => void>
}

type Machine = Core & {zag: Zag}

type ZagCause = ReturnType<zagTooltip.Service['event']['current']>
type OpenRequest = {details: zagTooltip.OpenChangeDetails; cancelable: ChangeDetails | undefined}
type MemberUpdate = {member: TooltipMember; previous: TooltipMember}
type RawZagEvent =
  | {type: 'open'; value: string; replaces: 'open'}
  | {type: 'pointer.move'; value: string}
  | {type: 'pointer.leave'}
  | {type: 'close'; replaces: 'open'}
  | {type: 'close'; src: 'keydown.escape'}

const CLOSE_DELAY = 80
const POSITIONING = {strategy: 'fixed', placement: 'top', gutter: 6} as const

const {closing: zagClosing} = zagTooltip.machine.states

const tooltipPlacedOnlyByTheStateItIsIn = {
  ...zagTooltip,
  described: describeAnatomy(zagTooltip.anatomy.build()),
  machine: {
    ...zagTooltip.machine,
    on: {...zagTooltip.machine.on, 'triggerValue.set': {actions: ['setTriggerValue']}},
    states: {
      ...zagTooltip.machine.states,
      closing: {
        ...zagClosing,
        on: {...zagClosing.on, 'triggerValue.set': {target: 'open' as const, actions: ['setTriggerValue']}},
      },
    },
  },
}
const HIDDEN_FROM_AGENT = {shown: () => false}
const POINTER_LEAVE: RawZagEvent = {type: 'pointer.leave'}
const CLOSE_WITHOUT_READING_DISPOSED_API: RawZagEvent = {type: 'close', replaces: 'open'}
const ESCAPE_CLOSE: RawZagEvent = {type: 'close', src: 'keydown.escape'}
const INITIAL_STATE: TooltipState = {
  activeKey: null,
  activeTriggerElement: null,
  openKey: null,
  glide: null,
  exiting: false,
  warm: false,
  entrance: 'cold',
}

export function createTooltipMachine(options: TooltipMachineOptions): TooltipMachine {
  const core = createCore(options)
  const machine: Machine = {...core, zag: createZag(core, () => machine)}
  createEventListener(
    () => core.environment().getDocument(),
    'visibilitychange',
    () => closeOnHiddenPage(machine),
  )
  createEventListener(
    () => core.environment().getDocument(),
    'keydown',
    (event) => closeOnEscape(machine, event),
    {capture: true},
  )
  createEventListener(
    () => core.environment().getWindow().matchMedia(REDUCED_MOTION_QUERY),
    'change',
    (event) => stopMotionWhenReduced(machine, event),
  )
  return exposeMachine(machine)
}

function createCore(options: TooltipMachineOptions): Core {
  const {timings, environment} = options
  const [state, setState] = createStore<TooltipState>({...INITIAL_STATE})
  return {
    id: `tooltip-${createUniqueId()}`,
    timings,
    environment,
    members: new ReactiveMap(),
    state,
    setState,
    endWarm: createDebouncer(() => setState('warm', false), {wait: () => timings.warmWindow}),
  }
}

function createZag(core: Core, machineOnEvent: Accessor<Machine>): Zag {
  const props = mergeProps(() => machineProps(core), {
    id: core.id,
    ids: {trigger: (key: string | undefined) => triggerId(core, key)},
    onOpenChange: (details: zagTooltip.OpenChangeDetails, cancelable?: ChangeDetails) =>
      onOpenChange(machineOnEvent(), {details, cancelable}),
    onTriggerValueChange: (details: zagTooltip.TriggerValueChangeDetails) =>
      onTriggerValueChange(machineOnEvent(), details),
  })
  const service = useMachine({machine: tooltipPlacedOnlyByTheStateItIsIn, props, agent: HIDDEN_FROM_AGENT})
  const api = createMemo(() => zagTooltip.connect(service, service.normalize))
  return {service, api}
}

function machineProps(core: Core): UseTooltipProps {
  const member: TooltipRootProps = activeMember(core)?.props ?? {}
  return {
    openDelay: readOpenDelay(core),
    closeDelay: CLOSE_DELAY,
    closeOnClick: member.closeOnClick,
    closeOnPointerDown: member.closeOnPointerDown,
    closeOnScroll: false,
    positioning: {...POSITIONING, ...member.positioning},
  }
}

function readOpenDelay(core: Core): number {
  if (core.state.warm || core.state.exiting || prefersReducedMotion()) return 0
  return activeMember(core)?.props.openDelay ?? core.timings.openDelay
}

function activeMember(core: Core): TooltipMember | undefined {
  const key = core.state.activeKey
  return key === null ? undefined : core.members.get(key)
}

function triggerId(core: Core, key: string | undefined): string {
  if (key === undefined) return `${core.id}-trigger`
  return core.members.get(key)?.props.ids?.trigger ?? `${core.id}-trigger-${key}`
}

function onOpenChange(machine: Machine, {details, cancelable}: OpenRequest): void {
  const member = causingMember(machine)
  if (isRefused(member, details.open)) {
    cancelable?.cancel()
    return
  }
  if (details.open) onOpened(machine)
  else onClosed(machine)
  machine.setState('openKey', details.open ? (member?.key ?? null) : null)
}

function causingMember(machine: Machine): TooltipMember | undefined {
  const {value} = readCause(machine)
  return (typeof value === 'string' ? machine.members.get(value) : undefined) ?? activeMember(machine)
}

function isRefused(member: TooltipMember | undefined, open: boolean): boolean {
  return member?.props.open !== undefined && member.props.open !== open
}

function onOpened(machine: Machine): void {
  const isRevival = machine.state.exiting
  if (!isRevival) machine.setState('glide', null)
  machine.setState({entrance: readEntrance(machine), warm: false, exiting: false})
}

function onClosed(machine: Machine): void {
  const wasOpen = machine.state.openKey !== null
  machine.setState('glide', null)
  if (wasOpen) startExit(machine)
  else machine.setState('exiting', false)
}

function readEntrance(machine: Machine): TooltipEntrance {
  if (readCause(machine).src === 'trigger.focus' || prefersReducedMotion()) return 'instant'
  return machine.state.warm ? 'warm' : 'cold'
}

function readCause(machine: Machine): ZagCause {
  return machine.zag.service.event.current()
}

function startExit(machine: Machine): void {
  machine.setState('exiting', machine.state.entrance !== 'instant' && !prefersReducedMotion())
  startWarm(machine)
}

function startWarm(machine: Machine): void {
  if (machine.timings.warmWindow === 0) return
  machine.setState('warm', true)
  machine.endWarm.maybeExecute()
}

function onTriggerValueChange(machine: Machine, details: zagTooltip.TriggerValueChangeDetails): void {
  machine.setState({
    activeKey: details.value,
    activeTriggerElement: details.triggerElement,
    glide: readGlide(machine, details),
  })
  if (machine.state.openKey === null) return
  const entering = activeMember(machine)
  if (isRefused(entering, true)) closeRefused(machine)
  else machine.setState('openKey', entering?.key ?? null)
}

function closeRefused(machine: Machine): void {
  machine.setState('openKey', null)
  close(machine)
}

function readGlide(machine: Machine, details: zagTooltip.TriggerValueChangeDetails): TooltipGlide | null {
  const from = machine.state.activeKey
  if (from === null || details.value === null || !isGlideCause(machine)) return null
  return {
    leavingKey: from === details.value ? null : from,
    travel: swapTravel({from: machine.state.activeTriggerElement, to: details.triggerElement}),
  }
}

function isGlideCause(machine: Machine): boolean {
  const isShown = machine.state.openKey !== null || machine.state.exiting
  return isShown && readCause(machine).src !== 'trigger.focus' && !prefersReducedMotion()
}

function close(machine: Machine): void {
  machine.zag.api().setOpen(false)
}

function closeOnHiddenPage(machine: Machine): void {
  if (machine.environment().getDocument().visibilityState === 'hidden') close(machine)
}

function closeOnEscape(machine: Machine, event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.isComposing || !machine.zag.api().open) return
  event.stopPropagation()
  sendRawZagEvent(machine, ESCAPE_CLOSE)
}

function exposeMachine(machine: Machine): TooltipMachine {
  const isActiveMember = createSelector(() => machine.state.activeKey)
  return {
    api: machine.zag.api,
    entrance: () => machine.state.entrance,
    arming: () => readArming(machine),
    glide: {
      current: () => machine.state.glide,
      settle: () => machine.setState('glide', null),
      endSwap: (leavingKey) => endSwap(machine, leavingKey),
    },
    exit: {playing: () => machine.state.exiting, end: () => endExitUnlessReopening(machine)},
    show: {trigger: (key) => show(machine, key), cancel: () => cancelOpening(machine)},
    members: {
      find: (key) => machine.members.get(key),
      join: (member) => join(machine, member),
      leave: (key) => leave(machine, key),
    },
    triggers: {remove: (key) => dropActiveTrigger(machine, key)},
    active: {key: () => machine.state.activeKey, isMember: isActiveMember},
  }
}

function readArming(machine: Machine): TooltipArming | null {
  const element = machine.state.activeTriggerElement
  const delay = readOpenDelay(machine)
  if (element === null || delay === 0 || !isOpening(machine)) return null
  const placement = activeMember(machine)?.props.positioning?.placement ?? POSITIONING.placement
  return {element, delay, side: sideFromPlacement(placement)}
}

function stopMotionWhenReduced(machine: Machine, event: MediaQueryListEvent): void {
  if (event.matches) machine.setState({glide: null, exiting: false})
}

function isOpening(machine: Machine): boolean {
  return machine.zag.service.state.matches('opening')
}

function endExitUnlessReopening(machine: Machine): void {
  if (!isOpening(machine)) machine.setState('exiting', false)
}

function endSwap(machine: Machine, leavingKey: string): void {
  const {glide} = machine.state
  if (glide?.leavingKey === leavingKey) machine.setState('glide', {leavingKey: null, travel: glide.travel})
}

function show(machine: Machine, key: string): void {
  const api = machine.zag.api()
  if (!api.open) sendRawZagEvent(machine, {type: 'open', value: key, replaces: 'open'})
  else if (isClosing(machine) || api.triggerValue !== key) switchLikePointer(machine, key)
}

function switchLikePointer(machine: Machine, key: string): void {
  sendRawZagEvent(machine, POINTER_LEAVE)
  sendRawZagEvent(machine, {type: 'pointer.move', value: key})
}

function isClosing(machine: Machine): boolean {
  return machine.zag.service.state.matches('closing')
}

function cancelOpening(machine: Machine): void {
  if (isOpening(machine)) close(machine)
}

function join(machine: Machine, member: TooltipMember): void {
  const previous = machine.members.get(member.key)
  machine.members.set(member.key, member)
  if (previous === undefined) return
  followOpen(machine, {member, previous})
  closeWhenDisabled(machine, {member, previous})
}

function followOpen(machine: Machine, {member, previous}: MemberUpdate): void {
  const {open} = member.props
  if (open === undefined || open === previous.props.open) return
  const isOpen = machine.state.openKey === member.key
  if (open && !isOpen) show(machine, member.key)
  if (!open && isOpen) close(machine)
}

function closeWhenDisabled(machine: Machine, {member, previous}: MemberUpdate): void {
  const isActive = machine.state.activeKey === member.key
  if (member.props.disabled && !previous.props.disabled && isActive) close(machine)
}

function leave(machine: Machine, key: string): void {
  machine.members.delete(key)
  dropActiveTrigger(machine, key)
}

function dropActiveTrigger(machine: Machine, key: string): void {
  if (machine.state.activeKey === key) dropTriggerInCleanup(machine)
}

function dropTriggerInCleanup(machine: Machine): void {
  sendRawZagEvent(machine, POINTER_LEAVE)
  sendRawZagEvent(machine, CLOSE_WITHOUT_READING_DISPOSED_API)
}

function sendRawZagEvent(machine: Machine, event: RawZagEvent): void {
  machine.zag.service.send(event)
}
