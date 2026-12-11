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

export type TooltipRootProps = ComponentProps<typeof Ark.Root>
export type TooltipApi = ReturnType<UseTooltipReturn>
export type TooltipMember = {key: string; props: TooltipRootProps}
export type TooltipTimings = {openDelay: number; warmWindow: number}
type TooltipMachineOptions = {timings: TooltipTimings; environment: Accessor<UseEnvironmentContext>}
type MemberTrigger = {key: string; value: string | undefined}
type Entrance = 'cold' | 'warm' | 'instant'

export type TooltipMachine = {
  environment: Accessor<UseEnvironmentContext>
  api: Accessor<TooltipApi>
  show: (value: string) => void
  entrance: () => Entrance
  members: {
    find: (key: string) => TooltipMember | undefined
    join: (member: TooltipMember) => void
    leave: (key: string) => void
    show: (key: string) => void
  }
  triggers: {add: (value: string) => void; remove: (value: string) => void}
  active: {trigger: () => MemberTrigger | undefined; member: () => TooltipMember | undefined}
}

type TooltipState = {activeTriggerValue: string | null; warm: boolean; shownKey: string | null; entrance: Entrance}

type Group = {
  id: string
  timings: TooltipTimings
  environment: Accessor<UseEnvironmentContext>
  members: ReactiveMap<string, TooltipMember>
  triggers: Set<string>
  state: TooltipState
  setState: SetStoreFunction<TooltipState>
  endWarm: Scheduled<[]>
}

type ZagService = zagTooltip.Service & Pick<ReturnType<typeof useMachine>, 'normalize'>

type Machine = Group & {zag: {service: ZagService; api: Accessor<TooltipApi>}}

type ZagCallbacks = Pick<UseTooltipProps, 'onOpenChange' | 'onTriggerValueChange'>
type ZagCause = ReturnType<zagTooltip.Service['event']['current']>
type OpenRequest = {details: zagTooltip.OpenChangeDetails; change: ChangeDetails | undefined; cause: ZagCause}
type TriggerSwitch = {details: zagTooltip.TriggerValueChangeDetails; close: () => void}
type Refusal = {member: TooltipMember; asked: boolean; cancel: () => void; close?: () => void}
type MemberChange = {member: TooltipMember; previous: TooltipMember}

const SEPARATOR = ':'
const CLOSE_DELAY = 80
const POSITIONING = {strategy: 'fixed', placement: 'top', gutter: 6} as const
const HIDDEN_FROM_AGENT = {shown: () => false}
const INITIAL_STATE: TooltipState = {activeTriggerValue: null, warm: false, shownKey: null, entrance: 'cold'}

export function createTooltipMachine(options: TooltipMachineOptions): TooltipMachine {
  const group = createGroup(options)
  const service = useMachine({
    machine: zagTooltip,
    props: zagProps(group, {
      onOpenChange: (details, change?: ChangeDetails) => {
        onOpenChange(group, {details, change, cause: service.event.current()})
      },
      onTriggerValueChange: (details) => {
        onTriggerValueChange(group, {details, close: () => close(service)})
      },
    }),
    agent: HIDDEN_FROM_AGENT,
  })
  const api = createMemo(() => connectZag(service))
  const machine: Machine = {...group, zag: {service, api}}
  createEventListener(
    () => options.environment().getDocument(),
    'visibilitychange',
    () => closeOnHiddenPage(machine),
  )
  return exposeMachine(machine)
}

export function encodeTrigger(trigger: MemberTrigger): string {
  return trigger.value === undefined ? trigger.key : `${trigger.key}${SEPARATOR}${trigger.value}`
}

export function decodeTrigger(encoded: string): MemberTrigger {
  const at = encoded.indexOf(SEPARATOR)
  if (at === -1) return {key: encoded, value: undefined}
  return {key: encoded.slice(0, at), value: encoded.slice(at + SEPARATOR.length)}
}

function createGroup(options: TooltipMachineOptions): Group {
  const [state, setState] = createStore<TooltipState>({...INITIAL_STATE})
  return {
    id: `tooltip-${createUniqueId()}`,
    timings: options.timings,
    environment: options.environment,
    members: new ReactiveMap(),
    triggers: new Set(),
    state,
    setState,
    endWarm: debounce(() => setState('warm', false), options.timings.warmWindow),
  }
}

function zagProps(group: Group, callbacks: ZagCallbacks) {
  const ownIds = {trigger: (value: string | undefined) => triggerId(group, value)}
  return mergeProps(() => machineProps(group), {id: group.id, ids: ownIds}, callbacks)
}

function connectZag(service: ZagService): TooltipApi {
  return zagTooltip.connect(service, service.normalize)
}

function machineProps(group: Group): UseTooltipProps {
  const member = activeMember(group)?.props
  const openDelay = member?.openDelay ?? group.timings.openDelay
  return {
    openDelay: group.state.warm || prefersReducedMotion() ? 0 : openDelay,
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

function activeMember(group: Group): TooltipMember | undefined {
  const trigger = activeTrigger(group)
  return trigger === undefined ? undefined : group.members.get(trigger.key)
}

function activeTrigger(group: Group): MemberTrigger | undefined {
  const value = group.state.activeTriggerValue
  return value === null ? undefined : decodeTrigger(value)
}

function triggerId(group: Group, encoded: string | undefined): string {
  if (encoded === undefined) return `${group.id}-trigger`
  const trigger = decodeTrigger(encoded)
  const memberIds = group.members.get(trigger.key)?.props.ids?.trigger
  if (typeof memberIds === 'function') return memberIds(trigger.value)
  if (typeof memberIds === 'string' && trigger.value === undefined) return memberIds
  return `${group.id}-trigger-${encoded}`
}

function onOpenChange(group: Group, request: OpenRequest): void {
  const {open} = request.details
  const member = activeMember(group)
  if (member !== undefined && isRefused(member, request.details)) {
    refuse({member, asked: open, cancel: () => request.change?.cancel()})
    return
  }
  const wasShown = group.state.shownKey !== null
  if (open) group.setState({entrance: readEntrance(group, request.cause), warm: false})
  else if (wasShown) startWarm(group)
  moveShown(group, open ? (member?.key ?? null) : null)
}

function isRefused(member: TooltipMember, request: zagTooltip.OpenChangeDetails): boolean {
  return member.props.open !== undefined && member.props.open !== request.open
}

function refuse(refusal: Refusal): void {
  refusal.cancel()
  refusal.member.props.onOpenChange?.({open: refusal.asked})
  refusal.close?.()
}

function readEntrance(group: Group, cause: ZagCause): Entrance {
  if (group.state.warm) return 'warm'
  return cause.src === 'trigger.focus' ? 'instant' : 'cold'
}

function startWarm(group: Group): void {
  if (group.timings.warmWindow === 0) return
  group.setState('warm', true)
  group.endWarm()
}

function moveShown(group: Group, key: string | null): void {
  const previous = group.state.shownKey
  if (previous === key) return
  group.setState('shownKey', key)
  announce(group, {key: previous, open: false})
  announce(group, {key, open: true})
}

function announce(group: Group, change: {key: string | null; open: boolean}): void {
  const member = change.key === null ? undefined : group.members.get(change.key)
  if (member === undefined || member.props.open === change.open) return
  member.props.onOpenChange?.({open: change.open})
}

function onTriggerValueChange(group: Group, change: TriggerSwitch): void {
  const previous = activeMember(group)
  group.setState('activeTriggerValue', change.details.value)
  const member = activeMember(group)
  announceTriggerValue(group, {previous, member, triggerElement: change.details.triggerElement})
  if (group.state.shownKey === null) return
  if (member !== undefined && isRefused(member, {open: true})) {
    refuse({member, asked: true, cancel: () => moveShown(group, null), close: change.close})
    return
  }
  moveShown(group, member?.key ?? null)
}

function announceTriggerValue(
  group: Group,
  change: {previous?: TooltipMember; member?: TooltipMember; triggerElement: HTMLElement | null},
): void {
  const {previous, member} = change
  if (previous !== undefined && previous.key !== member?.key) {
    previous.props.onTriggerValueChange?.({value: null, triggerElement: null})
  }
  member?.props.onTriggerValueChange?.({
    value: activeTrigger(group)?.value ?? null,
    triggerElement: change.triggerElement,
  })
}

function closeOnHiddenPage(machine: Machine): void {
  if (machine.environment().getDocument().visibilityState === 'hidden') close(machine.zag.service)
}

function exposeMachine(machine: Machine): TooltipMachine {
  return {
    environment: machine.environment,
    api: machine.zag.api,
    show: (value) => show(machine, value),
    entrance: () => machine.state.entrance,
    members: {
      find: (key) => machine.members.get(key),
      join: (member) => join(machine, member),
      leave: (key) => leave(machine, key),
      show: (key) => showMember(machine, key),
    },
    triggers: {add: (value) => addTrigger(machine, value), remove: (value) => removeTrigger(machine, value)},
    active: {trigger: () => activeTrigger(machine), member: () => activeMember(machine)},
  }
}

function show(machine: Machine, value: string): void {
  if (isClosing(machine)) return
  const api = machine.zag.api()
  if (!api.open) openAtTrigger(machine, value)
  else if (api.triggerValue !== value) api.setTriggerValue(value)
}

function isClosing(machine: Machine): boolean {
  return machine.zag.service.state.matches('closing')
}

function showMember(machine: Machine, key: string): void {
  const member = machine.members.get(key)
  if (member !== undefined) show(machine, openingValue(machine, member))
}

function openingValue(machine: Machine, member: TooltipMember): string {
  const {key, props} = member
  const active = activeTrigger(machine)
  if (typeof props.triggerValue === 'string') return encodeTrigger({key, value: props.triggerValue})
  if (active?.key === key) return encodeTrigger(active)
  if (typeof props.defaultTriggerValue === 'string') return encodeTrigger({key, value: props.defaultTriggerValue})
  return firstTrigger(machine, key) ?? key
}

function firstTrigger(machine: Machine, key: string): string | undefined {
  return [...machine.triggers].find((value) => decodeTrigger(value).key === key)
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
  const isShown = machine.state.shownKey === member.key
  if (open && !isShown) showMember(machine, member.key)
  if (!open && isShown) close(machine.zag.service)
}

function followTriggerValue(machine: Machine, {member, previous}: MemberChange): void {
  const {triggerValue} = member.props
  if (typeof triggerValue !== 'string' || triggerValue === previous.props.triggerValue) return
  if (machine.state.shownKey === member.key) show(machine, encodeTrigger({key: member.key, value: triggerValue}))
}

function closeWhenDisabled(machine: Machine, {member, previous}: MemberChange): void {
  const isShown = machine.state.shownKey === member.key
  if (member.props.disabled && !previous.props.disabled && isShown) close(machine.zag.service)
}

function leave(machine: Machine, key: string): void {
  machine.members.delete(key)
  if (activeTrigger(machine)?.key === key) dropRemovedTrigger(machine)
}

function addTrigger(machine: Machine, value: string): void {
  machine.triggers.add(value)
}

function removeTrigger(machine: Machine, value: string): void {
  machine.triggers.delete(value)
  if (machine.state.activeTriggerValue === value) dropRemovedTrigger(machine)
}

function close(service: ZagService): void {
  connectZag(service).setOpen(false)
}

function openAtTrigger(machine: Machine, value: string): void {
  machine.zag.service.send({type: 'open', value, replaces: 'open'})
}

function dropRemovedTrigger(machine: Machine): void {
  machine.zag.service.send({type: 'pointer.leave'})
  machine.zag.service.send({type: 'close', replaces: 'open'})
}
