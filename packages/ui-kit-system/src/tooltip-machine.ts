import type {UseEnvironmentContext} from '@ark-ui/solid/environment'
import type {Tooltip as Ark, UseTooltipProps, UseTooltipReturn} from '@ark-ui/solid/tooltip'
import {createEventListener} from '@solid-primitives/event-listener'
import {ReactiveMap} from '@solid-primitives/map'
import {debounce, type Scheduled} from '@solid-primitives/scheduled'
import * as zagTooltip from '@zag-js/tooltip'
import {createMemo, createUniqueId, mergeProps, type Accessor, type ComponentProps} from 'solid-js'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {prefersReducedMotion} from './motion.js'
import {sideFromPlacement, swapTravel, type SwapTravel, type TooltipSide} from './tooltip-motion.js'

export type TooltipRootProps = ComponentProps<typeof Ark.Root>
export type TooltipApi = ReturnType<UseTooltipReturn>
export type TooltipMember = {key: string; props: TooltipRootProps}
export type TooltipTrigger = {key: string; value: string | undefined}
export type TooltipTimings = {openDelay: number; warmWindow: number}
export type TooltipGlide = {leavingKey: string | null; travel: SwapTravel}
export type TooltipArming = {element: HTMLElement; delay: number; side: TooltipSide}
type TooltipMachineOptions = {timings: TooltipTimings; environment: Accessor<UseEnvironmentContext>}
type Entrance = 'cold' | 'warm' | 'instant'

export type TooltipMachine = {
  environment: Accessor<UseEnvironmentContext>
  api: Accessor<TooltipApi>
  entrance: () => Entrance
  glide: () => TooltipGlide | undefined
  settle: () => void
  endSwap: (leavingKey: string) => void
  arming: () => TooltipArming | undefined
  showTrigger: (trigger: TooltipTrigger) => void
  showMember: (key: string) => void
  members: {
    find: (key: string) => TooltipMember | undefined
    join: (member: TooltipMember) => void
    leave: (key: string) => void
  }
  triggers: {add: (trigger: TooltipTrigger) => void; remove: (trigger: TooltipTrigger) => void}
  active: {trigger: () => TooltipTrigger | undefined; member: () => TooltipMember | undefined}
}

type TooltipState = {
  encodedActiveTrigger: string | null
  activeTriggerElement: HTMLElement | null
  announcedOpenKey: string | null
  glide: TooltipGlide | null
  warm: boolean
  entrance: Entrance
}

type ZagService = zagTooltip.Service & Pick<ReturnType<typeof useMachine>, 'normalize'>

type Machine = {
  id: string
  timings: TooltipTimings
  environment: Accessor<UseEnvironmentContext>
  members: ReactiveMap<string, TooltipMember>
  triggers: Set<string>
  state: TooltipState
  setState: SetStoreFunction<TooltipState>
  endWarm: Scheduled<[]>
  zag: {service: ZagService; api: Accessor<TooltipApi>}
}

type ZagCause = ReturnType<zagTooltip.Service['event']['current']>
type OpenRequest = {details: zagTooltip.OpenChangeDetails; change: ChangeDetails | undefined; cause: ZagCause}
type TriggerSwitch = {details: zagTooltip.TriggerValueChangeDetails; cause: ZagCause}
type MemberChange = {member: TooltipMember; previous: TooltipMember}
type EventTheApiLacks =
  | {type: 'open'; value: string; replaces: 'open'}
  | {type: 'pointer.leave'}
  | {type: 'close'; replaces: 'open'}

const SEPARATOR = ':'
const CLOSE_DELAY = 80
const POSITIONING = {strategy: 'fixed', placement: 'top', gutter: 6} as const
const HIDDEN_FROM_AGENT = {shown: () => false}
const INITIAL_STATE: TooltipState = {
  encodedActiveTrigger: null,
  activeTriggerElement: null,
  announcedOpenKey: null,
  glide: null,
  warm: false,
  entrance: 'cold',
}

export function createTooltipMachine(options: TooltipMachineOptions): TooltipMachine {
  const {timings, environment} = options
  const id = `tooltip-${createUniqueId()}`
  const members = new ReactiveMap<string, TooltipMember>()
  const [state, setState] = createStore<TooltipState>({...INITIAL_STATE})
  const props = mergeProps(() => machineProps({state, members, timings}), {
    id,
    ids: {trigger: (encoded: string | undefined) => triggerId({id, members}, encoded)},
    onOpenChange: (details: zagTooltip.OpenChangeDetails, change?: ChangeDetails) => {
      onOpenChange(machine, {details, change, cause: service.event.current()})
    },
    onTriggerValueChange: (details: zagTooltip.TriggerValueChangeDetails) => {
      onTriggerValueChange(machine, {details, cause: service.event.current()})
    },
  })
  const service = useMachine({machine: zagTooltip, props, agent: HIDDEN_FROM_AGENT})
  const api = createMemo(() => zagTooltip.connect(service, service.normalize))
  const endWarm = debounce(() => setState('warm', false), timings.warmWindow)
  const triggers = new Set<string>()
  const machine: Machine = {id, timings, environment, members, triggers, state, setState, endWarm, zag: {service, api}}
  createEventListener(
    () => environment().getDocument(),
    'visibilitychange',
    () => closeOnHiddenPage(machine),
  )
  return exposeMachine(machine)
}

export function encodeTrigger(trigger: TooltipTrigger): string {
  return trigger.value === undefined ? trigger.key : `${trigger.key}${SEPARATOR}${trigger.value}`
}

function decodeTrigger(encoded: string): TooltipTrigger {
  const at = encoded.indexOf(SEPARATOR)
  if (at === -1) return {key: encoded, value: undefined}
  return {key: encoded.slice(0, at), value: encoded.slice(at + SEPARATOR.length)}
}

function machineProps(machine: Pick<Machine, 'state' | 'members' | 'timings'>): UseTooltipProps {
  const member = activeMember(machine)?.props
  return {
    openDelay: readOpenDelay(machine),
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

function readOpenDelay(machine: Pick<Machine, 'state' | 'members' | 'timings'>): number {
  if (machine.state.warm || prefersReducedMotion()) return 0
  return activeMember(machine)?.props.openDelay ?? machine.timings.openDelay
}

function activeMember(machine: Pick<Machine, 'state' | 'members'>): TooltipMember | undefined {
  const trigger = activeTrigger(machine)
  return trigger === undefined ? undefined : machine.members.get(trigger.key)
}

function activeTrigger(machine: Pick<Machine, 'state'>): TooltipTrigger | undefined {
  const encoded = machine.state.encodedActiveTrigger
  return encoded === null ? undefined : decodeTrigger(encoded)
}

function triggerId(machine: Pick<Machine, 'id' | 'members'>, encoded: string | undefined): string {
  if (encoded === undefined) return `${machine.id}-trigger`
  const trigger = decodeTrigger(encoded)
  const memberIds = machine.members.get(trigger.key)?.props.ids?.trigger
  if (typeof memberIds === 'function') return memberIds(trigger.value)
  if (typeof memberIds === 'string' && trigger.value === undefined) return memberIds
  return `${machine.id}-trigger-${encoded}`
}

function onOpenChange(machine: Machine, request: OpenRequest): void {
  const {open} = request.details
  const member = activeMember(machine)
  if (member !== undefined && isRefused(member, request.details)) {
    request.change?.cancel()
    member.props.onOpenChange?.({open})
    return
  }
  const wasAnnounced = machine.state.announcedOpenKey !== null
  machine.setState('glide', null)
  if (open) machine.setState({entrance: readEntrance(machine, request.cause), warm: false})
  else if (wasAnnounced) startWarm(machine)
  announceOpenMember(machine, open ? (member?.key ?? null) : null)
}

function isRefused(member: TooltipMember, details: zagTooltip.OpenChangeDetails): boolean {
  return member.props.open !== undefined && member.props.open !== details.open
}

function readEntrance(machine: Machine, cause: ZagCause): Entrance {
  if (machine.state.warm) return 'warm'
  return cause.src === 'trigger.focus' ? 'instant' : 'cold'
}

function startWarm(machine: Machine): void {
  if (machine.timings.warmWindow === 0) return
  machine.setState('warm', true)
  machine.endWarm()
}

function announceOpenMember(machine: Machine, key: string | null): void {
  const previous = machine.state.announcedOpenKey
  if (previous === key) return
  machine.setState('announcedOpenKey', key)
  announce(machine, {key: previous, open: false})
  announce(machine, {key, open: true})
}

function announce(machine: Machine, change: {key: string | null; open: boolean}): void {
  const member = change.key === null ? undefined : machine.members.get(change.key)
  if (member === undefined || member.props.open === change.open) return
  member.props.onOpenChange?.({open: change.open})
}

function onTriggerValueChange(machine: Machine, change: TriggerSwitch): void {
  const {details} = change
  const previous = activeMember(machine)
  machine.setState({
    encodedActiveTrigger: details.value,
    activeTriggerElement: details.triggerElement,
    glide: readGlide(machine, change),
  })
  const member = activeMember(machine)
  announceTriggerValue(machine, {previous, member, triggerElement: details.triggerElement})
  if (machine.state.announcedOpenKey === null) return
  if (member !== undefined && isRefused(member, {open: true})) {
    announceOpenMember(machine, null)
    member.props.onOpenChange?.({open: true})
    close(machine)
    return
  }
  announceOpenMember(machine, member?.key ?? null)
}

function readGlide(machine: Machine, change: TriggerSwitch): TooltipGlide | null {
  const from = activeTrigger(machine)
  const {value, triggerElement} = change.details
  if (from === undefined || value === null || !isGlideCause(machine, change.cause)) return null
  const to = decodeTrigger(value)
  return {
    leavingKey: from.key === to.key ? null : from.key,
    travel: swapTravel({from: machine.state.activeTriggerElement, to: triggerElement}),
  }
}

function isGlideCause(machine: Machine, cause: ZagCause): boolean {
  return machine.state.announcedOpenKey !== null && cause.src !== 'trigger.focus' && !prefersReducedMotion()
}

function announceTriggerValue(
  machine: Machine,
  change: {previous?: TooltipMember; member?: TooltipMember; triggerElement: HTMLElement | null},
): void {
  const {previous, member} = change
  if (previous !== undefined && previous.key !== member?.key) {
    previous.props.onTriggerValueChange?.({value: null, triggerElement: null})
  }
  member?.props.onTriggerValueChange?.({
    value: activeTrigger(machine)?.value ?? null,
    triggerElement: change.triggerElement,
  })
}

function closeOnHiddenPage(machine: Machine): void {
  if (machine.environment().getDocument().visibilityState === 'hidden') close(machine)
}

function exposeMachine(machine: Machine): TooltipMachine {
  return {
    environment: machine.environment,
    api: machine.zag.api,
    entrance: () => machine.state.entrance,
    glide: () => machine.state.glide ?? undefined,
    settle: () => machine.setState('glide', null),
    endSwap: (leavingKey) => endSwap(machine, leavingKey),
    arming: () => readArming(machine),
    showTrigger: (trigger) => show(machine, encodeTrigger(trigger)),
    showMember: (key) => showMember(machine, key),
    members: {
      find: (key) => machine.members.get(key),
      join: (member) => join(machine, member),
      leave: (key) => leave(machine, key),
    },
    triggers: {add: (trigger) => addTrigger(machine, trigger), remove: (trigger) => removeTrigger(machine, trigger)},
    active: {trigger: () => activeTrigger(machine), member: () => activeMember(machine)},
  }
}

function endSwap(machine: Machine, leavingKey: string): void {
  if (machine.state.glide?.leavingKey === leavingKey) machine.setState('glide', {leavingKey: null})
}

function readArming(machine: Machine): TooltipArming | undefined {
  const element = machine.state.activeTriggerElement
  const delay = readOpenDelay(machine)
  if (element === null || delay === 0 || !machine.zag.service.state.matches('opening')) return undefined
  const placement = activeMember(machine)?.props.positioning?.placement ?? POSITIONING.placement
  return {element, delay, side: sideFromPlacement(placement)}
}

function show(machine: Machine, encoded: string): void {
  if (isClosing(machine)) return
  const api = machine.zag.api()
  if (!api.open) sendEventTheApiLacks(machine, {type: 'open', value: encoded, replaces: 'open'})
  else if (api.triggerValue !== encoded) api.setTriggerValue(encoded)
}

function isClosing(machine: Machine): boolean {
  return machine.zag.service.state.matches('closing')
}

function showMember(machine: Machine, key: string): void {
  const member = machine.members.get(key)
  if (member !== undefined) show(machine, openingEncoded(machine, member))
}

function openingEncoded(machine: Machine, member: TooltipMember): string {
  const {key, props} = member
  const active = activeTrigger(machine)
  if (typeof props.triggerValue === 'string') return encodeTrigger({key, value: props.triggerValue})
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
  const change = {member, previous}
  followOpen(machine, change)
  followTriggerValue(machine, change)
  closeWhenDisabled(machine, change)
}

function followOpen(machine: Machine, {member, previous}: MemberChange): void {
  const {open} = member.props
  if (open === undefined || open === previous.props.open) return
  const isAnnounced = machine.state.announcedOpenKey === member.key
  if (open && !isAnnounced) showMember(machine, member.key)
  if (!open && isAnnounced) close(machine)
}

function followTriggerValue(machine: Machine, {member, previous}: MemberChange): void {
  const {triggerValue} = member.props
  if (typeof triggerValue !== 'string' || triggerValue === previous.props.triggerValue) return
  if (machine.state.announcedOpenKey === member.key)
    show(machine, encodeTrigger({key: member.key, value: triggerValue}))
}

function closeWhenDisabled(machine: Machine, {member, previous}: MemberChange): void {
  const isAnnounced = machine.state.announcedOpenKey === member.key
  if (member.props.disabled && !previous.props.disabled && isAnnounced) close(machine)
}

function leave(machine: Machine, key: string): void {
  machine.members.delete(key)
  if (activeTrigger(machine)?.key === key) dropRemovedTrigger(machine)
}

function addTrigger(machine: Machine, trigger: TooltipTrigger): void {
  machine.triggers.add(encodeTrigger(trigger))
}

function removeTrigger(machine: Machine, trigger: TooltipTrigger): void {
  const encoded = encodeTrigger(trigger)
  machine.triggers.delete(encoded)
  if (machine.state.encodedActiveTrigger === encoded) dropRemovedTrigger(machine)
}

function close(machine: Machine): void {
  machine.zag.api().setOpen(false)
}

function dropRemovedTrigger(machine: Machine): void {
  sendEventTheApiLacks(machine, {type: 'pointer.leave'})
  sendEventTheApiLacks(machine, {type: 'close', replaces: 'open'})
}

function sendEventTheApiLacks(machine: Machine, event: EventTheApiLacks): void {
  machine.zag.service.send(event)
}
