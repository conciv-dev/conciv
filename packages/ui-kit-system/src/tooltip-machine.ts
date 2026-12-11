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

type Shared = {
  id: string
  timings: TooltipTimings
  environment: Accessor<UseEnvironmentContext>
  members: ReactiveMap<string, TooltipMember>
  triggers: Set<string>
  state: TooltipState
  setState: SetStoreFunction<TooltipState>
  endWarm: Scheduled<[]>
}

type Machine = Shared & {zag: {service: zagTooltip.Service; api: Accessor<TooltipApi>}}

type ZagCallbacks = {
  onOpenChange: (details: zagTooltip.OpenChangeDetails, change?: ChangeDetails) => void
  onTriggerValueChange: (details: zagTooltip.TriggerValueChangeDetails) => void
}
type ZagCause = {src?: string | undefined}
type OpenRequest = {details: zagTooltip.OpenChangeDetails; change: ChangeDetails | undefined; cause: ZagCause}
type TriggerSwitch = {details: zagTooltip.TriggerValueChangeDetails; close: () => void}
type MemberChange = {member: TooltipMember; previous: TooltipMember}

const SEPARATOR = ':'
const CLOSE_DELAY = 80
const POSITIONING = {strategy: 'fixed', placement: 'top', gutter: 6} as const
const HIDDEN_FROM_AGENT = {shown: () => false}
const CLOSE = {type: 'close', replaces: 'open'}
const INITIAL_STATE: TooltipState = {activeTriggerValue: null, warm: false, shownKey: null, entrance: 'cold'}

export function createTooltipMachine(options: TooltipMachineOptions): TooltipMachine {
  const shared = createShared(options)
  const service = useMachine({
    machine: zagTooltip,
    props: zagProps(shared, {
      onOpenChange: (details, change) => {
        onOpenChange(shared, {details, change, cause: service.event.current()})
      },
      onTriggerValueChange: (details) => {
        onTriggerValueChange(shared, {details, close: () => service.send(CLOSE)})
      },
    }),
    agent: HIDDEN_FROM_AGENT,
  })
  const api = createMemo(() => zagTooltip.connect(service, service.normalize))
  const machine: Machine = {...shared, zag: {service, api}}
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

function createShared(options: TooltipMachineOptions): Shared {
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

function zagProps(shared: Shared, callbacks: ZagCallbacks) {
  const ownIds = {trigger: (value: string | undefined) => triggerId(shared, value)}
  return mergeProps(() => machineProps(shared), {id: shared.id, ids: ownIds}, callbacks)
}

function machineProps(shared: Shared): UseTooltipProps {
  const member = activeMember(shared)?.props
  const openDelay = member?.openDelay ?? shared.timings.openDelay
  return {
    openDelay: shared.state.warm || prefersReducedMotion() ? 0 : openDelay,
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

function activeMember(shared: Shared): TooltipMember | undefined {
  const trigger = activeTrigger(shared)
  return trigger === undefined ? undefined : shared.members.get(trigger.key)
}

function activeTrigger(shared: Shared): MemberTrigger | undefined {
  const value = shared.state.activeTriggerValue
  return value === null ? undefined : decodeTrigger(value)
}

function triggerId(shared: Shared, encoded: string | undefined): string {
  if (encoded === undefined) return `${shared.id}-trigger`
  const trigger = decodeTrigger(encoded)
  const memberIds = shared.members.get(trigger.key)?.props.ids?.trigger
  if (typeof memberIds === 'function') return memberIds(trigger.value)
  if (typeof memberIds === 'string' && trigger.value === undefined) return memberIds
  return `${shared.id}-trigger-${encoded}`
}

function onOpenChange(shared: Shared, request: OpenRequest): void {
  const {open} = request.details
  const member = activeMember(shared)
  if (member !== undefined && isRefused(member, request.details)) {
    request.change?.cancel()
    announce(shared, {key: member.key, open})
    return
  }
  const wasShown = shared.state.shownKey !== null
  if (open) shared.setState({entrance: readEntrance(shared, request.cause), warm: false})
  else if (wasShown) startWarm(shared)
  moveShown(shared, open ? (member?.key ?? null) : null)
}

function isRefused(member: TooltipMember, request: zagTooltip.OpenChangeDetails): boolean {
  return member.props.open !== undefined && member.props.open !== request.open
}

function announce(shared: Shared, change: {key: string | null; open: boolean}): void {
  const member = change.key === null ? undefined : shared.members.get(change.key)
  if (member === undefined || member.props.open === change.open) return
  member.props.onOpenChange?.({open: change.open})
}

function readEntrance(shared: Shared, cause: ZagCause): Entrance {
  if (shared.state.warm) return 'warm'
  return cause.src === 'trigger.focus' ? 'instant' : 'cold'
}

function startWarm(shared: Shared): void {
  if (shared.timings.warmWindow === 0) return
  shared.setState('warm', true)
  shared.endWarm()
}

function moveShown(shared: Shared, key: string | null): void {
  const previous = shared.state.shownKey
  if (previous === key) return
  shared.setState('shownKey', key)
  announce(shared, {key: previous, open: false})
  announce(shared, {key, open: true})
}

function onTriggerValueChange(shared: Shared, change: TriggerSwitch): void {
  const previous = activeMember(shared)
  shared.setState('activeTriggerValue', change.details.value)
  const member = activeMember(shared)
  announceTriggerValue(shared, {previous, member, triggerElement: change.details.triggerElement})
  if (shared.state.shownKey === null) return
  if (member !== undefined && isRefused(member, {open: true})) refuseSwitch(shared, {member, close: change.close})
  else moveShown(shared, member?.key ?? null)
}

function announceTriggerValue(
  shared: Shared,
  change: {previous?: TooltipMember; member?: TooltipMember; triggerElement: HTMLElement | null},
): void {
  const {previous, member} = change
  if (previous !== undefined && previous.key !== member?.key) {
    previous.props.onTriggerValueChange?.({value: null, triggerElement: null})
  }
  member?.props.onTriggerValueChange?.({
    value: activeTrigger(shared)?.value ?? null,
    triggerElement: change.triggerElement,
  })
}

function refuseSwitch(shared: Shared, refusal: {member: TooltipMember; close: () => void}): void {
  moveShown(shared, null)
  announce(shared, {key: refusal.member.key, open: true})
  refusal.close()
}

function closeOnHiddenPage(machine: Machine): void {
  if (machine.environment().getDocument().visibilityState === 'hidden') close(machine)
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
    triggers: {
      add: (value) => {
        machine.triggers.add(value)
      },
      remove: (value) => removeTrigger(machine, value),
    },
    active: {trigger: () => activeTrigger(machine), member: () => activeMember(machine)},
  }
}

function show(machine: Machine, value: string): void {
  const api = machine.zag.api()
  if (!api.open) openAt(machine, value)
  else if (machine.zag.service.state.matches('open') && api.triggerValue !== value) api.setTriggerValue(value)
}

function openAt(machine: Machine, value: string): void {
  machine.zag.service.send({type: 'open', value, replaces: 'open'})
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
  if (!open && isShown) close(machine)
}

function followTriggerValue(machine: Machine, {member, previous}: MemberChange): void {
  const {triggerValue} = member.props
  if (typeof triggerValue !== 'string' || triggerValue === previous.props.triggerValue) return
  if (machine.state.shownKey === member.key) show(machine, encodeTrigger({key: member.key, value: triggerValue}))
}

function closeWhenDisabled(machine: Machine, {member, previous}: MemberChange): void {
  const isShown = machine.state.shownKey === member.key
  if (member.props.disabled && !previous.props.disabled && isShown) close(machine)
}

function leave(machine: Machine, key: string): void {
  machine.members.delete(key)
  if (activeTrigger(machine)?.key === key) dropActiveTrigger(machine)
}

function removeTrigger(machine: Machine, value: string): void {
  machine.triggers.delete(value)
  if (machine.state.activeTriggerValue === value) dropActiveTrigger(machine)
}

function dropActiveTrigger(machine: Machine): void {
  machine.zag.service.send({type: 'pointer.leave'})
  close(machine)
}

function close(machine: Machine): void {
  machine.zag.service.send(CLOSE)
}
