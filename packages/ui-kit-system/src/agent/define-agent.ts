import {
  createMemo,
  createRenderEffect,
  createSignal,
  createUniqueId,
  on,
  onCleanup,
  splitProps,
  untrack,
  type Accessor,
} from 'solid-js'
import {mergeProps, normalizeProps, useMachine} from '@zag-js/solid'
import {createScope, type Machine, type MachineSchema, type Params, type Service} from '@zag-js/core'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {useFieldContext} from '@ark-ui/solid/field'
import {useLocaleContext} from '@ark-ui/solid/locale'
import {log} from 'evlog'
import {isHTMLElement} from '../realm.js'
import {useAgentContext} from './agent-context.js'
import {
  createHeldState,
  selectHeldValue,
  transitionHeld,
  type HeldDetails,
  type HeldEffect,
  type HeldEvent,
} from './held-machine.js'
import {resolveSource, type ChangeSource} from './modality.js'
import type {AgentDefinition, AgentInstance, Part} from './registry-machine.js'

type MethodName<Api> = {
  [Key in keyof Api]: Api[Key] extends (...args: never[]) => unknown ? Key : never
}[keyof Api] &
  string

type ChangeDetails = {reason: string; source: ChangeSource; cancel(): void}

type ChangeCallback = {call(details: object, change?: ChangeDetails): void}['call']

type CallbackName = `on${string}`

type PropKey<Schema extends MachineSchema> = keyof Schema['props'] & string

type AgentProps<Props> = {
  readonly [Key in keyof Props]?: Key extends CallbackName
    ? ChangeCallback | undefined
    : Key extends 'dir' | 'getRootNode'
      ? unknown
      : Props[Key]
} & {
  readonly [name: CallbackName]: ChangeCallback | undefined
  readonly id?: string | undefined
  readonly dir?: unknown
  readonly getRootNode?: unknown
}

type FieldIds = {label: string | undefined; control: string | undefined}

type FieldFlag = 'disabled' | 'readOnly' | 'invalid' | 'required'

type PartIds = {id?: string | undefined; 'data-part'?: string | undefined}

type PartProps = (...args: never[]) => PartIds

type AgentApi = {
  getRootProps?: PartProps
  getContentProps?: PartProps
  getInputProps?: PartProps
  getTextareaProps?: PartProps
}

type Agent<Schema extends MachineSchema, Api extends object> = AgentDefinition<Api, Partial<Schema['props']>> & {
  name: string
  anatomy: {build: () => Record<string, {selector: string}>}
  machine: Machine<Schema>
  connect: (service: Service<Schema>, normalize: typeof normalizeProps) => Api
  actions: readonly MethodName<Api>[]
  props: readonly PropKey<Schema>[]
  commit?: Extract<PropKey<Schema>, CallbackName>
  defaults?: {readonly [Key in PropKey<Schema>]?: Schema['props'][Key]}
  state?: (api: Api) => Record<string, unknown>
  fieldIds?: (ids: FieldIds) => Record<string, string | undefined>
}

type AgentCall = {readonly callId: string | undefined}

type EventFields = {readonly [key: string]: unknown; readonly agentCall?: AgentCall | undefined}

type StampedEvent = EventFields & {readonly previousEvent?: EventFields | undefined}

type ZagDetails = {readonly [key: string]: unknown}

const defaultControlled: readonly string[] = ['open', 'value', 'checked']

const fieldFlags: readonly FieldFlag[] = ['disabled', 'readOnly', 'invalid', 'required']

const focusMoves = /^(focus[A-Z]|setInitialFocus$|setFinalFocus$|trapFocus$|restoreFocus|moveFocus)/

const capitalize = (key: string) => `${key.charAt(0).toUpperCase()}${key.slice(1)}`

const changeName = (key: string): CallbackName => `on${capitalize(key)}Change`

function readStamp(event: StampedEvent): AgentCall | undefined {
  return (event.previousEvent ?? event).agentCall
}

function withoutFocus<EventParams extends {event: StampedEvent}, Result>(implementations: {
  readonly [name: string]: (params: EventParams) => Result
}) {
  const wrapped: Record<string, (params: EventParams) => Result | undefined> = {}
  for (const [name, implementation] of Object.entries(implementations)) {
    if (focusMoves.test(name)) {
      wrapped[name] = (params) => (readStamp(params.event) ? undefined : implementation(params))
    }
  }
  return wrapped
}

function skipFocus<Schema extends MachineSchema>(
  implementations: NonNullable<Machine<Schema>['implementations']>,
): NonNullable<Machine<Schema>['implementations']> {
  const {actions, effects} = implementations
  return {
    ...implementations,
    actions: actions && {...actions, ...withoutFocus<Params<Schema>, void>(actions)},
    effects: effects && {...effects, ...withoutFocus<Params<Schema>, void | VoidFunction>(effects)},
  }
}

function defineAgent<Schema extends MachineSchema, Api extends object>(
  definition: Agent<Schema, Api>,
): Agent<Schema, Api> {
  const implementations = definition.machine.implementations
  const machine: Machine<Schema> = implementations
    ? {...definition.machine, implementations: skipFocus(implementations)}
    : definition.machine
  return {...definition, machine}
}

function ownPart(read: PartProps | undefined) {
  const props = read && read.length === 0 ? read() : undefined
  return {slot: props?.['data-part'] ?? '', id: props?.id}
}

function readPart(el: HTMLElement, slot: string): Part {
  const key = el.getAttribute('data-value')
  return key === null ? {slot, el} : {slot, key, el}
}

function readParts({
  owned,
  scope,
  selector,
}: {
  owned: readonly {slot: string; id: string | undefined}[]
  scope: Service<MachineSchema>['scope']
  selector: string
}): Part[] {
  const containers = owned.flatMap(({slot, id}) => {
    const el = id === undefined ? null : scope.getById(id)
    return isHTMLElement(el) ? [{slot, el}] : []
  })
  const parts = containers.filter((part, index) => containers.findIndex((each) => each.el === part.el) === index)
  const elements = new Set<Element>(parts.map((part) => part.el))
  for (const {el: container} of parts.slice()) {
    for (const el of container.querySelectorAll(selector)) {
      if (isHTMLElement(el) && !elements.has(el)) {
        elements.add(el)
        parts.push({slot: el.getAttribute('data-part') ?? '', el})
      }
    }
  }
  return parts.map(({slot, el}) => readPart(el, slot))
}

function useAgent<Schema extends MachineSchema, Api extends AgentApi>({
  agent,
  props,
}: {
  agent: Agent<Schema, Api>
  props: AgentProps<Schema['props']>
}): {api: Accessor<Api>; service: Service<Schema>} {
  const locale = useLocaleContext()
  const environment = useEnvironmentContext()
  const field = useFieldContext()
  const context = useAgentContext()
  const propKey = (name: string) => agent.props.find((key) => key === name)
  const has = (name: string) => propKey(name) !== undefined
  const ownId = untrack(() => props.id)
  const id = typeof ownId === 'string' ? ownId : createUniqueId()
  const keys = (agent.controlled ?? defaultControlled).flatMap((name) => agent.props.filter((key) => key === name))
  const machineDefaults = agent.machine.props?.({
    props: {},
    scope: createScope({getRootNode: () => environment().getDocument()}),
  })
  const readDefault = (key: string) => {
    const name = propKey(`default${capitalize(key)}`)
    return name === undefined ? undefined : props[name]
  }
  const fallback = (key: PropKey<Schema>) => {
    const name = propKey(`default${capitalize(key)}`)
    return (name === undefined ? undefined : machineDefaults?.[name]) ?? machineDefaults?.[key] ?? agent.defaults?.[key]
  }
  const initial = (name: string) => {
    const key = propKey(name)
    const value = key === undefined ? undefined : (untrack(() => props[key] ?? readDefault(key)) ?? fallback(key))
    if (value === undefined && import.meta.env?.DEV) {
      log.warn({
        action: 'agent',
        message: `${agent.name} has no default for its controlled ${name}, so it starts undefined.`,
        component: agent.name,
        key: name,
      })
    }
    return value
  }
  const [held, setHeld] = createSignal(createHeldState({keys, initial}))
  const commitName: CallbackName | undefined = agent.commit
  const [, machineView] = splitProps(props, [
    'dir',
    'getRootNode',
    'id',
    ...keys.flatMap((key) => agent.props.filter((name) => name === changeName(key))),
    ...agent.props.filter((name) => name === commitName),
  ])
  const controlledKeys = createMemo(() => keys.filter((key) => props[key] !== undefined))
  const changeCallbacks = createMemo(() => keys.map((key) => ({key, callback: props[changeName(key)]})))
  const commitCallback = createMemo(() => (commitName === undefined ? undefined : props[commitName]))
  const lastChange = new Map<string, ZagDetails>()
  const zagCommitted: {callId: string | undefined; keys: Set<string>} = {callId: undefined, keys: new Set()}

  function dispatch(event: HeldEvent, zagDetails: ZagDetails = {}) {
    const {state, effects} = transitionHeld(untrack(held), event)
    setHeld(state)
    effects.forEach((effect) => run(effect, zagDetails))
  }

  function run(effect: HeldEffect, zagDetails: ZagDetails) {
    if (effect.type === 'report') {
      context?.registry.report({
        id,
        key: effect.key,
        value: effect.value,
        previous: effect.previous,
        details: effect.details,
      })
      return
    }
    if (effect.type === 'store') {
      dispatch({type: 'propChanged', key: effect.key, value: effect.value})
      return
    }
    callApp({key: effect.key, details: effect.details, zagDetails})
  }

  function callApp({key, details, zagDetails}: {key: string; details: HeldDetails; zagDetails: ZagDetails}) {
    const callback = untrack(changeCallbacks).find((entry) => entry.key === key)?.callback
    const state = {canceled: false}
    const cancel = () => {
      if (state.canceled) {
        return
      }
      state.canceled = true
      dispatch({type: 'canceled', key})
      context?.registry.cancel({id, key, source: details.source})
    }
    callback?.(zagDetails, {reason: details.reason, source: details.source, cancel})
    if (!state.canceled) {
      dispatch({type: 'settled', key})
    }
  }

  function readCause() {
    const event = service.event.current()
    const stamp = readStamp(event)
    const reason = typeof event.type === 'string' && event.type !== '' ? event.type : 'imperative'
    const sourceOf = context?.sourceOf
    const input = context?.inputEvent()
    const source = resolveSource({
      reason,
      eventSource: sourceOf && input ? () => sourceOf(input) : undefined,
      cause: stamp ? 'agent' : undefined,
    })
    if (stamp && stamp.callId !== zagCommitted.callId) {
      zagCommitted.callId = stamp.callId
      zagCommitted.keys.clear()
    }
    return {stamp, reason, source}
  }

  function committing(zagDetails: ZagDetails) {
    const {stamp, reason, source} = readCause()
    untrack(commitCallback)?.(zagDetails)
    for (const key of agent.commits ?? []) {
      if (stamp) {
        zagCommitted.keys.add(key)
      }
      context?.registry.settle({
        id,
        key,
        value: zagDetails[key],
        details: stamp?.callId === undefined ? {reason, source} : {reason, source, callId: stamp.callId},
      })
    }
  }

  function requested(key: PropKey<Schema>, zagDetails: ZagDetails) {
    const {stamp, reason, source} = readCause()
    lastChange.set(key, zagDetails)
    const value = zagDetails[key]
    const controlled = untrack(controlledKeys).includes(key)
    dispatch(
      stamp?.callId === undefined
        ? {type: 'requested', key, value, zagDetails, reason, source, controlled}
        : {type: 'requested', key, value, zagDetails, reason, source, controlled, callId: stamp.callId},
      zagDetails,
    )
  }

  for (const key of keys) {
    createRenderEffect(
      on(
        () => props[key],
        (value) => {
          if (value !== undefined) {
            dispatch({type: 'propChanged', key, value})
          }
        },
        {defer: true},
      ),
    )
  }

  const fieldProps = createMemo(() => {
    const fieldContext = field?.()
    const ids = fieldContext && agent.fieldIds?.({label: fieldContext.ids.label, control: fieldContext.ids.control})
    const flags: Partial<Record<FieldFlag, boolean>> = {}
    for (const flag of fieldContext ? fieldFlags.filter(has) : []) {
      flags[flag] = fieldContext?.[flag]
    }
    return {...(ids ? {ids} : {}), ...flags}
  })

  const ownProps = createMemo(() => {
    const values: Partial<Record<PropKey<Schema>, unknown>> = {}
    const handlers: Record<CallbackName, ((details: ZagDetails) => void) | undefined> = {}
    for (const key of keys) {
      values[key] = selectHeldValue(held(), key)
      handlers[changeName(key)] = (details) => requested(key, details)
    }
    if (commitName !== undefined) {
      handlers[commitName] = committing
    }
    return {...values, ...handlers, id, dir: locale().dir, getRootNode: environment().getRootNode}
  })

  const service = useMachine(agent.machine, () => mergeProps(fieldProps, machineView, ownProps))

  const agentWindow: {open: boolean; callId: string | undefined} = {open: false, callId: undefined}

  function stampedService(stamp: () => AgentCall | undefined): Service<Schema> {
    return {
      getStatus: service.getStatus,
      state: service.state,
      context: service.context,
      send: (event) => {
        const agentCall = stamp()
        service.send(agentCall ? {...event, agentCall} : event)
      },
      prop: service.prop,
      get scope() {
        return service.scope
      },
      computed: service.computed,
      refs: service.refs,
      event: service.event,
    }
  }

  const agentService = (callId: string | undefined) => stampedService(() => ({callId}))

  const windowService = stampedService(() => (agentWindow.open ? {callId: agentWindow.callId} : undefined))

  const api = createMemo(() => agent.connect(windowService, normalizeProps))

  const selector = Object.values(agent.anatomy.build())
    .map((part) => part.selector)
    .join(', ')

  const instance: AgentInstance<Api> = {
    id,
    name: agent.name,
    get: () => {
      const current = api()
      const values = new Map(Object.entries(current))
      const state: Record<string, unknown> = {}
      for (const key of agent.props) {
        const value: unknown = service.prop(key)
        if (typeof value !== 'function') {
          state[key] = value
        }
      }
      for (const key of keys) {
        state[key] = values.get(key)
      }
      return {...state, ...agent.state?.(current)}
    },
    within: ({callId, run: body}) => {
      agentWindow.open = true
      agentWindow.callId = callId
      try {
        return body()
      } finally {
        agentWindow.open = false
        agentWindow.callId = undefined
      }
    },
    api: ({callId}) => agent.connect(agentService(callId), normalizeProps),
    parts: () => {
      const current = api()
      return readParts({
        owned: [current.getRootProps, current.getContentProps, current.getInputProps, current.getTextareaProps].map(
          ownPart,
        ),
        scope: service.scope,
        selector,
      })
    },
  }

  if (commitName !== undefined) {
    instance.commit = ({key, value}) => {
      if (zagCommitted.keys.delete(key)) {
        return
      }
      untrack(commitCallback)?.(lastChange.get(key) ?? {[key]: value})
    }
  }

  if (context) {
    const kept = {instance, unwatch: context.registry.watch({instance, definition: agent})}
    onCleanup(() => kept.unwatch())
  }

  return {api, service}
}

export {defineAgent, useAgent, type Agent, type ChangeDetails, type MethodName}
