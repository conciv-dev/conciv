import type {UseEnvironmentContext} from '@ark-ui/solid/environment'
import type {Tooltip as Ark, UseTooltipProps, UseTooltipReturn} from '@ark-ui/solid/tooltip'
import {createEventListener} from '@solid-primitives/event-listener'
import {ReactiveMap} from '@solid-primitives/map'
import {REDUCED_MOTION_QUERY} from '@internal/uno-preset/media'
import * as zagTooltip from '@zag-js/tooltip'
import {
  createMemo,
  createSelector,
  createUniqueId,
  mergeProps,
  onCleanup,
  type Accessor,
  type ComponentProps,
} from 'solid-js'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {prefersReducedMotion, sideFromPlacement, type PlacementSide} from './motion.js'
import {swapTravel, type SwapTravel} from './tooltip-motion.js'

export type TooltipRootProps = ComponentProps<typeof Ark.Root>
export type TooltipApi = ReturnType<UseTooltipReturn>
export type ZagTriggerProps = ReturnType<TooltipApi['getTriggerProps']>
export type TooltipMember = {key: string; props: TooltipRootProps}
export type TooltipTrigger = {key: string; value: string | undefined}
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
  show: {
    trigger: (trigger: TooltipTrigger) => void
    member: (key: string, selected?: string) => void
    cancel: () => void
  }
  members: {
    find: (key: string) => TooltipMember | undefined
    join: (member: TooltipMember) => void
    leave: (key: string) => void
  }
  triggers: {add: (trigger: TooltipTrigger) => void; remove: (trigger: TooltipTrigger) => void}
  active: {
    trigger: () => TooltipTrigger | null
    isMember: (key: string) => boolean
  }
}

type TooltipState = {
  encodedActiveTrigger: string | null
  activeTriggerElement: HTMLElement | null
  announcedOpenKey: string | null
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
  triggers: Set<string>
  state: TooltipState
  setState: SetStoreFunction<TooltipState>
  endWarm: (wait: number) => void
}

type Machine = Core & {zag: Zag}

type ZagCause = ReturnType<zagTooltip.Service['event']['current']>
type OpenRequest = {details: zagTooltip.OpenChangeDetails; cancelable: ChangeDetails | undefined}
type Refusal = {member: TooltipMember; asked: boolean; undo: () => void}
type MemberUpdate = {member: TooltipMember; previous: TooltipMember}
type MemberRequest = {key: string; selected?: string | undefined}
type MemberOpening = {member: TooltipMember; selected: string | undefined}
type HandOff = {leaving: TooltipMember | undefined; entering: TooltipMember | undefined}
type Announcement = {key: string | null; open: boolean}
type RawZagEvent =
  | {type: 'open'; value: string; replaces: 'open'}
  | {type: 'pointer.move'; value: string}
  | {type: 'pointer.leave'}
  | {type: 'close'; replaces: 'open'}
  | {type: 'close'; src: 'keydown.escape'}

const SEPARATOR = ':'
const CLOSE_DELAY = 80
const POSITIONING = {strategy: 'fixed', placement: 'top', gutter: 6} as const
const HIDDEN_FROM_AGENT = {shown: () => false}
const POINTER_LEAVE: RawZagEvent = {type: 'pointer.leave'}
const CLOSE_WITHOUT_READING_DISPOSED_API: RawZagEvent = {type: 'close', replaces: 'open'}
const ESCAPE_CLOSE: RawZagEvent = {type: 'close', src: 'keydown.escape'}
const INITIAL_STATE: TooltipState = {
  encodedActiveTrigger: null,
  activeTriggerElement: null,
  announcedOpenKey: null,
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
    (event) => stopGlideWhenReduced(machine, event),
  )
  return exposeMachine(machine)
}

export function encodeTrigger(trigger: TooltipTrigger): string {
  return trigger.value === undefined ? trigger.key : `${trigger.key}${SEPARATOR}${trigger.value}`
}

function createCore(options: TooltipMachineOptions): Core {
  const {timings, environment} = options
  const [state, setState] = createStore<TooltipState>({...INITIAL_STATE})
  return {
    id: `tooltip-${createUniqueId()}`,
    timings,
    environment,
    members: new ReactiveMap(),
    triggers: new Set(),
    state,
    setState,
    endWarm: createRestartingTimeout(() => setState('warm', false)),
  }
}

function createRestartingTimeout(run: () => void): (wait: number) => void {
  const pending: {timeout?: ReturnType<typeof setTimeout>} = {}
  onCleanup(() => clearTimeout(pending.timeout))
  return (wait) => {
    clearTimeout(pending.timeout)
    pending.timeout = setTimeout(run, wait)
  }
}

function createZag(core: Core, machineOnEvent: Accessor<Machine>): Zag {
  const props = mergeProps(() => machineProps(core), {
    id: core.id,
    ids: {
      trigger: (encoded: string | undefined) => triggerId(core, encoded),
      get content() {
        return activeMember(core)?.props.ids?.content
      },
    },
    onOpenChange: (details: zagTooltip.OpenChangeDetails, cancelable?: ChangeDetails) =>
      onOpenChange(machineOnEvent(), {details, cancelable}),
    onTriggerValueChange: (details: zagTooltip.TriggerValueChangeDetails) =>
      onTriggerValueChange(machineOnEvent(), details),
  })
  const service = useMachine({machine: zagTooltip, props, agent: HIDDEN_FROM_AGENT})
  const api = createMemo(() => zagTooltip.connect(service, service.normalize))
  return {service, api}
}

function machineProps(core: Core): UseTooltipProps {
  const member: TooltipRootProps = activeMember(core)?.props ?? {}
  return {
    openDelay: readOpenDelay(core),
    closeDelay: member.closeDelay ?? CLOSE_DELAY,
    interactive: member.interactive,
    closeOnClick: member.closeOnClick,
    closeOnPointerDown: member.closeOnPointerDown,
    closeOnEscape: member.closeOnEscape,
    closeOnScroll: member.closeOnScroll ?? false,
    'aria-label': member['aria-label'],
    positioning: {...POSITIONING, ...member.positioning},
  }
}

function readOpenDelay(core: Core): number {
  if (core.state.warm || core.state.exiting || prefersReducedMotion()) return 0
  return activeMember(core)?.props.openDelay ?? core.timings.openDelay
}

function activeMember(core: Core): TooltipMember | undefined {
  const trigger = activeTrigger(core)
  return trigger === null ? undefined : core.members.get(trigger.key)
}

function activeTrigger(core: Core): TooltipTrigger | null {
  const encoded = core.state.encodedActiveTrigger
  return encoded === null ? null : decodeTrigger(encoded)
}

function decodeTrigger(encoded: string): TooltipTrigger {
  const at = encoded.indexOf(SEPARATOR)
  if (at === -1) return {key: encoded, value: undefined}
  return {key: encoded.slice(0, at), value: encoded.slice(at + SEPARATOR.length)}
}

function triggerId(core: Core, encoded: string | undefined): string {
  if (encoded === undefined) return `${core.id}-trigger`
  const trigger = decodeTrigger(encoded)
  const memberIds = core.members.get(trigger.key)?.props.ids?.trigger
  if (typeof memberIds === 'function') return memberIds(trigger.value)
  if (typeof memberIds === 'string' && trigger.value === undefined) return memberIds
  return `${core.id}-trigger-${encoded}`
}

function onOpenChange(machine: Machine, request: OpenRequest): void {
  const {open} = request.details
  const member = activeMember(machine)
  if (member !== undefined && isRefused(member, request.details)) {
    refuse({member, asked: open, undo: () => request.cancelable?.cancel()})
    return
  }
  if (open) onOpened(machine)
  else onClosed(machine)
  announceOpenMember(machine, open ? (member?.key ?? null) : null)
}

function onOpened(machine: Machine): void {
  const isRevival = machine.state.exiting
  if (!isRevival) machine.setState('glide', null)
  machine.setState({entrance: readEntrance(machine), warm: false, exiting: false})
}

function onClosed(machine: Machine): void {
  const wasAnnounced = machine.state.announcedOpenKey !== null
  machine.setState('glide', null)
  if (wasAnnounced) startExit(machine)
  else machine.setState('exiting', false)
}

function isRefused(member: TooltipMember, details: zagTooltip.OpenChangeDetails): boolean {
  return member.props.open !== undefined && member.props.open !== details.open
}

function refuse(refusal: Refusal): void {
  refusal.undo()
  refusal.member.props.onOpenChange?.({open: refusal.asked})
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
  machine.endWarm(machine.timings.warmWindow)
}

function announceOpenMember(machine: Machine, key: string | null): void {
  const previous = machine.state.announcedOpenKey
  if (previous === key) return
  machine.setState('announcedOpenKey', key)
  announceOpen(machine, {key: previous, open: false})
  announceOpen(machine, {key, open: true})
}

function announceOpen(machine: Machine, announcement: Announcement): void {
  const member = announcement.key === null ? undefined : machine.members.get(announcement.key)
  if (member === undefined || member.props.open === announcement.open) return
  member.props.onOpenChange?.({open: announcement.open})
}

function onTriggerValueChange(machine: Machine, details: zagTooltip.TriggerValueChangeDetails): void {
  const leaving = activeMember(machine)
  machine.setState({
    encodedActiveTrigger: details.value,
    activeTriggerElement: details.triggerElement,
    glide: readGlide(machine, details),
  })
  const entering = activeMember(machine)
  announceHandOff(machine, {leaving, entering})
  if (machine.state.announcedOpenKey === null) return
  if (entering !== undefined && isRefused(entering, {open: true})) {
    refuse({member: entering, asked: true, undo: () => closeUnannounced(machine)})
    return
  }
  announceOpenMember(machine, entering?.key ?? null)
}

function readGlide(machine: Machine, details: zagTooltip.TriggerValueChangeDetails): TooltipGlide | null {
  const from = activeTrigger(machine)
  if (from === null || details.value === null || !isGlideCause(machine)) return null
  const to = decodeTrigger(details.value)
  return {
    leavingKey: from.key === to.key ? null : from.key,
    travel: swapTravel({from: machine.state.activeTriggerElement, to: details.triggerElement}),
  }
}

function isGlideCause(machine: Machine): boolean {
  const isShown = machine.state.announcedOpenKey !== null || machine.state.exiting
  return isShown && readCause(machine).src !== 'trigger.focus' && !prefersReducedMotion()
}

function announceHandOff(machine: Machine, {leaving, entering}: HandOff): void {
  if (leaving !== undefined && leaving.key !== entering?.key) {
    leaving.props.onTriggerValueChange?.({value: null, triggerElement: null})
  }
  entering?.props.onTriggerValueChange?.({
    value: activeTrigger(machine)?.value ?? null,
    triggerElement: machine.state.activeTriggerElement,
  })
}

function closeUnannounced(machine: Machine): void {
  announceOpenMember(machine, null)
  close(machine)
}

function close(machine: Machine): void {
  machine.zag.api().setOpen(false)
}

function closeOnHiddenPage(machine: Machine): void {
  if (machine.environment().getDocument().visibilityState === 'hidden') close(machine)
}

function closeOnEscape(machine: Machine, event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.isComposing || !machine.zag.api().open) return
  if (activeMember(machine)?.props.closeOnEscape === false) return
  event.stopPropagation()
  sendRawZagEvent(machine, ESCAPE_CLOSE)
}

function exposeMachine(machine: Machine): TooltipMachine {
  const isActiveMember = createSelector(() => activeTrigger(machine)?.key ?? null)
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
    show: {
      trigger: (trigger) => show(machine, encodeTrigger(trigger)),
      member: (key, selected) => showMember(machine, {key, selected}),
      cancel: () => cancelOpening(machine),
    },
    members: {
      find: (key) => machine.members.get(key),
      join: (member) => join(machine, member),
      leave: (key) => leave(machine, key),
    },
    triggers: {add: (trigger) => addTrigger(machine, trigger), remove: (trigger) => removeTrigger(machine, trigger)},
    active: {
      trigger: () => activeTrigger(machine),
      isMember: isActiveMember,
    },
  }
}

function readArming(machine: Machine): TooltipArming | null {
  const element = machine.state.activeTriggerElement
  const delay = readOpenDelay(machine)
  if (element === null || delay === 0 || !isOpening(machine)) return null
  const placement = activeMember(machine)?.props.positioning?.placement ?? POSITIONING.placement
  return {element, delay, side: sideFromPlacement(placement)}
}

function stopGlideWhenReduced(machine: Machine, event: MediaQueryListEvent): void {
  if (event.matches) machine.setState('glide', null)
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

function show(machine: Machine, encoded: string): void {
  const api = machine.zag.api()
  if (!api.open) sendRawZagEvent(machine, {type: 'open', value: encoded, replaces: 'open'})
  else if (isClosing(machine) || api.triggerValue !== encoded) switchLikePointer(machine, encoded)
}

function switchLikePointer(machine: Machine, encoded: string): void {
  sendRawZagEvent(machine, POINTER_LEAVE)
  sendRawZagEvent(machine, {type: 'pointer.move', value: encoded})
}

function isClosing(machine: Machine): boolean {
  return machine.zag.service.state.matches('closing')
}

function cancelOpening(machine: Machine): void {
  if (isOpening(machine)) close(machine)
}

function showMember(machine: Machine, request: MemberRequest): void {
  const member = machine.members.get(request.key)
  if (member !== undefined) show(machine, openingEncoded(machine, {member, selected: request.selected}))
}

function openingEncoded(machine: Machine, opening: MemberOpening): string {
  const {key, props} = opening.member
  const active = activeTrigger(machine)
  if (typeof props.triggerValue === 'string') return encodeTrigger({key, value: props.triggerValue})
  if (opening.selected !== undefined) return encodeTrigger({key, value: opening.selected})
  if (active?.key === key) return encodeTrigger(active)
  if (typeof props.defaultTriggerValue === 'string') return encodeTrigger({key, value: props.defaultTriggerValue})
  return firstTrigger(machine, key) ?? key
}

function firstTrigger(machine: Machine, key: string): string | undefined {
  return [...machine.triggers].find((encoded) => decodeTrigger(encoded).key === key)
}

function join(machine: Machine, member: TooltipMember): void {
  const previous = machine.members.get(member.key)
  machine.members.set(member.key, member)
  if (previous === undefined) return
  const update = {member, previous}
  followOpen(machine, update)
  followTriggerValue(machine, update)
  closeWhenDisabled(machine, update)
}

function followOpen(machine: Machine, {member, previous}: MemberUpdate): void {
  const {open} = member.props
  if (open === undefined || open === previous.props.open) return
  const isAnnounced = machine.state.announcedOpenKey === member.key
  if (open && !isAnnounced) showMember(machine, {key: member.key})
  if (!open && isAnnounced) close(machine)
}

function followTriggerValue(machine: Machine, {member, previous}: MemberUpdate): void {
  const {triggerValue} = member.props
  if (typeof triggerValue !== 'string' || triggerValue === previous.props.triggerValue) return
  if (machine.state.announcedOpenKey === member.key)
    show(machine, encodeTrigger({key: member.key, value: triggerValue}))
}

function closeWhenDisabled(machine: Machine, {member, previous}: MemberUpdate): void {
  const isActive = activeTrigger(machine)?.key === member.key
  if (member.props.disabled && !previous.props.disabled && isActive) close(machine)
}

function leave(machine: Machine, key: string): void {
  machine.members.delete(key)
  if (activeTrigger(machine)?.key === key) dropTriggerInCleanup(machine)
}

function addTrigger(machine: Machine, trigger: TooltipTrigger): void {
  machine.triggers.add(encodeTrigger(trigger))
}

function removeTrigger(machine: Machine, trigger: TooltipTrigger): void {
  const encoded = encodeTrigger(trigger)
  machine.triggers.delete(encoded)
  if (machine.state.encodedActiveTrigger === encoded) dropTriggerInCleanup(machine)
}

function dropTriggerInCleanup(machine: Machine): void {
  sendRawZagEvent(machine, POINTER_LEAVE)
  sendRawZagEvent(machine, CLOSE_WITHOUT_READING_DISPOSED_API)
}

function sendRawZagEvent(machine: Machine, event: RawZagEvent): void {
  machine.zag.service.send(event)
}
