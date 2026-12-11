import type {UseEnvironmentContext} from '@ark-ui/solid/environment'
import type {Tooltip as Ark, UseTooltipProps, UseTooltipReturn} from '@ark-ui/solid/tooltip'
import {createEventListener} from '@solid-primitives/event-listener'
import {ReactiveMap} from '@solid-primitives/map'
import {debounce, type Scheduled} from '@solid-primitives/scheduled'
import * as tooltip from '@zag-js/tooltip'
import {createMemo, createUniqueId, mergeProps, type Accessor, type ComponentProps} from 'solid-js'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {prefersReducedMotion} from './motion.js'
import {activeElementIn, isDocumentOrShadowRoot} from './realm.js'

export type TooltipRootProps = ComponentProps<typeof Ark.Root>
export type TooltipApi = ReturnType<UseTooltipReturn>
export type TooltipMember = {key: string; props: TooltipRootProps}
export type TooltipTimings = {openDelay: number; warmWindow: number}
type TooltipMachineOptions = {timings: TooltipTimings; environment: Accessor<UseEnvironmentContext>}
type MemberTrigger = {key: string; value: string | undefined}
type Entrance = 'cold' | 'warm' | 'instant'

export type TooltipMachine = {
  id: string
  environment: Accessor<UseEnvironmentContext>
  api: Accessor<TooltipApi>
  show: (value: string) => void
  entrance: () => Entrance
  members: {
    find: (key: string) => TooltipMember | undefined
    join: (member: TooltipMember) => void
    leave: (key: string) => void
  }
  active: {trigger: () => MemberTrigger | undefined; member: () => TooltipMember | undefined}
}

type TooltipState = {triggerValueForProps: string | null; warm: boolean; shownKey: string | null; entrance: Entrance}

type Machine = {
  id: string
  timings: TooltipTimings
  environment: Accessor<UseEnvironmentContext>
  members: ReactiveMap<string, TooltipMember>
  state: TooltipState
  setState: SetStoreFunction<TooltipState>
  endWarm: Scheduled<[]>
  zag: {api: Accessor<TooltipApi>; send: tooltip.Service['send']}
}

const SEPARATOR = ':'
const CLOSE_DELAY = 80
const POSITIONING = {strategy: 'fixed', placement: 'top', gutter: 6} as const
const HIDDEN_FROM_AGENT = {shown: () => false}
const INITIAL_STATE: TooltipState = {triggerValueForProps: null, warm: false, shownKey: null, entrance: 'cold'}

export function createTooltipMachine(options: TooltipMachineOptions): TooltipMachine {
  const [state, setState] = createStore<TooltipState>({...INITIAL_STATE})
  const machine: Machine = {
    id: `tooltip-${createUniqueId()}`,
    timings: options.timings,
    environment: options.environment,
    members: new ReactiveMap(),
    state,
    setState,
    endWarm: debounce(() => setState('warm', false), options.timings.warmWindow),
    zag: {api: () => connected(), send: (event) => service.send(event)},
  }
  const props = mergeProps(() => machineProps(machine), {
    onOpenChange: (details: tooltip.OpenChangeDetails, change?: ChangeDetails) =>
      onOpenChange(machine, {details, change}),
    onTriggerValueChange: (details: tooltip.TriggerValueChangeDetails) => onTriggerValueChange(machine, details),
  })
  const service = useMachine({machine: tooltip, props, agent: HIDDEN_FROM_AGENT})
  const connected = createMemo(() => tooltip.connect(service, service.normalize))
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

function machineProps(machine: Machine): UseTooltipProps {
  const member = activeMember(machine)?.props
  const openDelay = member?.openDelay ?? machine.timings.openDelay
  return {
    id: machine.id,
    ids: {trigger: (value) => triggerId(machine, value)},
    openDelay: machine.state.warm || prefersReducedMotion() ? 0 : openDelay,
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

function activeMember(machine: Machine): TooltipMember | undefined {
  const trigger = activeTrigger(machine)
  return trigger === undefined ? undefined : machine.members.get(trigger.key)
}

function activeTrigger(machine: Machine): MemberTrigger | undefined {
  const value = machine.state.triggerValueForProps
  return value === null ? undefined : decodeTrigger(value)
}

function triggerId(machine: Machine, encoded: string | undefined): string {
  if (encoded === undefined) return `${machine.id}-trigger`
  const trigger = decodeTrigger(encoded)
  const memberIds = machine.members.get(trigger.key)?.props.ids?.trigger
  if (typeof memberIds === 'function') return memberIds(trigger.value)
  if (typeof memberIds === 'string' && trigger.value === undefined) return memberIds
  return `${machine.id}-trigger-${encoded}`
}

function onOpenChange(machine: Machine, request: {details: tooltip.OpenChangeDetails; change?: ChangeDetails}): void {
  const {open} = request.details
  const member = activeMember(machine)
  if (member !== undefined && isRefused(member, request.details)) {
    request.change?.cancel()
    if (!member.props.disabled) announce(machine, {key: member.key, open})
    return
  }
  if (open) machine.setState({entrance: readEntrance(machine), warm: false})
  else if (machine.zag.api().open && machine.timings.warmWindow > 0) startWarm(machine)
  moveShown(machine, open ? (member?.key ?? null) : null)
}

function isRefused(member: TooltipMember, request: tooltip.OpenChangeDetails): boolean {
  const {props} = member
  return (request.open && props.disabled === true) || (props.open !== undefined && props.open !== request.open)
}

function announce(machine: Machine, change: {key: string | null; open: boolean}): void {
  const member = change.key === null ? undefined : machine.members.get(change.key)
  if (member === undefined || member.props.open === change.open) return
  member.props.onOpenChange?.({open: change.open})
}

function readEntrance(machine: Machine): Entrance {
  if (machine.state.warm) return 'warm'
  const trigger = findTriggerElement(machine)
  const focused = activeElementIn(machine.environment().getRootNode())
  const isFocusVisible = focused !== null && trigger?.contains(focused) === true && focused.matches(':focus-visible')
  return isFocusVisible ? 'instant' : 'cold'
}

function findTriggerElement(machine: Machine): HTMLElement | null {
  const root = machine.environment().getRootNode()
  const value = machine.state.triggerValueForProps
  if (value === null || !isDocumentOrShadowRoot(root)) return null
  return root.getElementById(triggerId(machine, value))
}

function startWarm(machine: Machine): void {
  machine.setState('warm', true)
  machine.endWarm()
}

function moveShown(machine: Machine, key: string | null): void {
  const previous = machine.state.shownKey
  if (previous === key) return
  machine.setState('shownKey', key)
  announce(machine, {key: previous, open: false})
  announce(machine, {key, open: true})
}

function onTriggerValueChange(machine: Machine, details: tooltip.TriggerValueChangeDetails): void {
  machine.setState('triggerValueForProps', details.value)
  const member = activeMember(machine)
  member?.props.onTriggerValueChange?.({
    value: activeTrigger(machine)?.value ?? null,
    triggerElement: details.triggerElement,
  })
  if (machine.state.shownKey === null) return
  if (member !== undefined && isRefused(member, {open: true})) refuseSwitch(machine, member)
  else moveShown(machine, member?.key ?? null)
}

function refuseSwitch(machine: Machine, member: TooltipMember): void {
  moveShown(machine, null)
  if (!member.props.disabled) announce(machine, {key: member.key, open: true})
  machine.zag.api().setOpen(false)
}

function closeOnHiddenPage(machine: Machine): void {
  if (machine.environment().getDocument().visibilityState === 'hidden') machine.zag.api().setOpen(false)
}

function exposeMachine(machine: Machine): TooltipMachine {
  return {
    id: machine.id,
    environment: machine.environment,
    api: machine.zag.api,
    show: (value) => show(machine, value),
    entrance: () => machine.state.entrance,
    members: {
      find: (key) => machine.members.get(key),
      join: (member) => join(machine, member),
      leave: (key) => leave(machine, key),
    },
    active: {trigger: () => activeTrigger(machine), member: () => activeMember(machine)},
  }
}

function show(machine: Machine, value: string): void {
  const api = machine.zag.api()
  if (api.open && api.triggerValue !== value) api.setTriggerValue(value)
  else openAt(machine, value)
}

function openAt(machine: Machine, value: string): void {
  machine.zag.send({type: 'open', value, replaces: 'open'})
}

function join(machine: Machine, member: TooltipMember): void {
  const previous = machine.members.get(member.key)
  machine.members.set(member.key, member)
  if (previous === undefined) return
  const isShown = machine.state.shownKey === member.key
  const {open, disabled} = member.props
  if (open !== undefined && open !== previous.props.open && open !== isShown) {
    if (open) show(machine, member.key)
    else machine.zag.api().setOpen(false)
  }
  if (disabled && !previous.props.disabled && isShown) machine.zag.api().setOpen(false)
}

function leave(machine: Machine, key: string): void {
  machine.members.delete(key)
  if (activeTrigger(machine)?.key === key) dropActiveTrigger(machine)
}

function dropActiveTrigger(machine: Machine): void {
  machine.zag.send({type: 'pointer.leave'})
  machine.zag.send({type: 'close', replaces: 'open'})
}
