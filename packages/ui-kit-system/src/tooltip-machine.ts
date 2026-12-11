import type {UseEnvironmentContext} from '@ark-ui/solid/environment'
import type {Tooltip as Ark, UseTooltipProps, UseTooltipReturn} from '@ark-ui/solid/tooltip'
import {ReactiveMap} from '@solid-primitives/map'
import {debounce, type Scheduled} from '@solid-primitives/scheduled'
import * as tooltip from '@zag-js/tooltip'
import {createMemo, createUniqueId, mergeProps, type Accessor, type ComponentProps} from 'solid-js'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {prefersReducedMotion} from './motion.js'
import {activeElementIn, isDocument, isShadowRoot} from './realm.js'

export type TooltipRootProps = ComponentProps<typeof Ark.Root>
export type TooltipApi = ReturnType<UseTooltipReturn>
export type TooltipMember = {key: string; props: TooltipRootProps}
type MemberTrigger = {key: string; value: string | undefined}
export type TooltipTimings = {openDelay: number; warmWindow: number}

type Entrance = 'cold' | 'warm' | 'instant'

type TooltipState = {
  triggerValue: string | null
  warm: boolean
  shown: string | null
  entrance: Entrance
}

export type TooltipMachine = {
  id: string
  timings: TooltipTimings
  environment: Accessor<UseEnvironmentContext>
  members: ReactiveMap<string, TooltipMember>
  state: TooltipState
  setState: SetStoreFunction<TooltipState>
  endWarm: Scheduled<[]>
  api: Accessor<TooltipApi>
  send: tooltip.Service['send']
}

const SEPARATOR = ':'
const CLOSE_DELAY = 80
const POSITIONING = {strategy: 'fixed', placement: 'top', gutter: 6} as const
const HIDDEN_FROM_AGENT = {shown: () => false}

export function encodeTrigger(trigger: MemberTrigger): string {
  return trigger.value === undefined ? trigger.key : `${trigger.key}${SEPARATOR}${trigger.value}`
}

export function decodeTrigger(encoded: string): MemberTrigger {
  const at = encoded.indexOf(SEPARATOR)
  if (at === -1) return {key: encoded, value: undefined}
  return {key: encoded.slice(0, at), value: encoded.slice(at + SEPARATOR.length)}
}

export function createTooltipMachine(options: {
  timings: TooltipTimings
  environment: Accessor<UseEnvironmentContext>
}): TooltipMachine {
  const [state, setState] = createStore<TooltipState>({triggerValue: null, warm: false, shown: null, entrance: 'cold'})
  const members = new ReactiveMap<string, TooltipMember>()
  const id = `tooltip-${createUniqueId()}`
  const props = mergeProps(() => machineProps({id, members, state, timings: options.timings}), {
    onOpenChange: (details: tooltip.OpenChangeDetails, change?: ChangeDetails) =>
      onOpenChange(machine, {details, change}),
    onTriggerValueChange: (details: tooltip.TriggerValueChangeDetails) => onTriggerValueChange(machine, details),
  })
  const service = useMachine({machine: tooltip, props, agent: HIDDEN_FROM_AGENT})
  const api = createMemo(() => tooltip.connect(service, service.normalize))
  const machine: TooltipMachine = {
    id,
    timings: options.timings,
    environment: options.environment,
    members,
    state,
    setState,
    endWarm: debounce(() => setState('warm', false), options.timings.warmWindow),
    api,
    send: service.send,
  }
  return machine
}

export function show(machine: TooltipMachine, value: string): void {
  const api = machine.api()
  if (api.open && api.triggerValue !== value) api.setTriggerValue(value)
  else machine.send({type: 'open', value, replaces: 'open'})
}

export function join(machine: TooltipMachine, member: TooltipMember): void {
  const previous = machine.members.get(member.key)
  machine.members.set(member.key, member)
  if (previous === undefined) return
  const shown = machine.state.shown === member.key
  const {open, disabled} = member.props
  if (open !== undefined && open !== previous.props.open && open !== shown) {
    if (open) show(machine, member.key)
    else machine.api().setOpen(false)
  }
  if (disabled && !previous.props.disabled && shown) machine.api().setOpen(false)
}

export function leave(machine: TooltipMachine, key: string): void {
  machine.members.delete(key)
  if (activeTrigger(machine)?.key !== key) return
  machine.send({type: 'pointer.leave'})
  machine.send({type: 'close', replaces: 'open'})
}

export function activeTrigger(machine: Pick<TooltipMachine, 'state'>): MemberTrigger | undefined {
  const value = machine.state.triggerValue
  return value === null ? undefined : decodeTrigger(value)
}

export function activeMember(machine: Pick<TooltipMachine, 'members' | 'state'>): TooltipMember | undefined {
  const trigger = activeTrigger(machine)
  return trigger === undefined ? undefined : machine.members.get(trigger.key)
}

function machineProps(machine: Pick<TooltipMachine, 'id' | 'members' | 'state' | 'timings'>): UseTooltipProps {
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

function onOpenChange(machine: TooltipMachine, request: {details: tooltip.OpenChangeDetails; change?: ChangeDetails}) {
  const {open} = request.details
  const member = activeMember(machine)
  if (member !== undefined && isRefused(member, request.details)) {
    request.change?.cancel()
    if (!member.props.disabled) announce(machine, {key: member.key, open})
    return
  }
  if (open) machine.setState({entrance: readEntrance(machine), warm: false})
  else if (machine.api().open && machine.timings.warmWindow > 0) startWarm(machine)
  moveShown(machine, open ? (member?.key ?? null) : null)
}

function onTriggerValueChange(machine: TooltipMachine, details: tooltip.TriggerValueChangeDetails): void {
  machine.setState('triggerValue', details.value)
  const member = activeMember(machine)
  member?.props.onTriggerValueChange?.({
    value: activeTrigger(machine)?.value ?? null,
    triggerElement: details.triggerElement,
  })
  if (machine.state.shown === null) return
  if (member !== undefined && isRefused(member, {open: true})) refuseSwitch(machine, member)
  else moveShown(machine, member?.key ?? null)
}

function startWarm(machine: TooltipMachine): void {
  machine.setState('warm', true)
  machine.endWarm()
}

function refuseSwitch(machine: TooltipMachine, member: TooltipMember): void {
  moveShown(machine, null)
  if (!member.props.disabled) announce(machine, {key: member.key, open: true})
  machine.api().setOpen(false)
}

function isRefused(member: TooltipMember, request: tooltip.OpenChangeDetails): boolean {
  const {props} = member
  return (request.open && props.disabled === true) || (props.open !== undefined && props.open !== request.open)
}

function announce(machine: TooltipMachine, change: {key: string | null; open: boolean}): void {
  const member = change.key === null ? undefined : machine.members.get(change.key)
  if (member === undefined || member.props.open === change.open) return
  member.props.onOpenChange?.({open: change.open})
}

function moveShown(machine: TooltipMachine, key: string | null): void {
  const shown = machine.state.shown
  if (shown === key) return
  machine.setState('shown', key)
  announce(machine, {key: shown, open: false})
  announce(machine, {key, open: true})
}

function readEntrance(machine: TooltipMachine): Entrance {
  if (machine.state.warm) return 'warm'
  const trigger = findTriggerElement(machine)
  const focused = activeElementIn(machine.environment().getRootNode())
  const isFocusVisible = focused !== null && trigger?.contains(focused) === true && focused.matches(':focus-visible')
  return isFocusVisible ? 'instant' : 'cold'
}

function triggerId(machine: Pick<TooltipMachine, 'id' | 'members'>, encoded: string | undefined): string {
  if (encoded === undefined) return `${machine.id}-trigger`
  const trigger = decodeTrigger(encoded)
  const memberIds = machine.members.get(trigger.key)?.props.ids?.trigger
  if (typeof memberIds === 'function') return memberIds(trigger.value)
  if (typeof memberIds === 'string' && trigger.value === undefined) return memberIds
  return `${machine.id}-trigger-${encoded}`
}

function findTriggerElement(machine: TooltipMachine): HTMLElement | null {
  const root = machine.environment().getRootNode()
  const value = machine.state.triggerValue
  if (value === null || (!isDocument(root) && !isShadowRoot(root))) return null
  return root.getElementById(triggerId(machine, value))
}
