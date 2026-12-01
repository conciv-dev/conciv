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

type Agent<Schema extends MachineSchema, Api extends object> = AgentDefinition & {
  name: string
  machine: Machine<Schema>
  connect: (service: Service<Schema>, normalize: typeof normalizeProps) => Api
  actions: readonly MethodName<Api>[]
  props: readonly PropKey<Schema>[]
  commit?: Extract<PropKey<Schema>, CallbackName>
  fieldIds?: (ids: FieldIds) => Record<string, string | undefined>
}

type Stamp = {callId: string | undefined}

type EventFields = {readonly [key: string]: unknown}

type StampedEvent = EventFields & {readonly previousEvent?: EventFields | undefined}

type ZagDetails = {readonly [key: string]: unknown}

const defaultControlled: readonly string[] = ['open', 'value', 'checked']

const fieldFlags: readonly FieldFlag[] = ['disabled', 'readOnly', 'invalid', 'required']

const focusMoves = /^(focus[A-Z]|setInitialFocus$|setFinalFocus$|trapFocus$|restoreFocus|moveFocus)/

const capitalize = (key: string) => `${key.charAt(0).toUpperCase()}${key.slice(1)}`

const changeName = (key: string): CallbackName => `on${capitalize(key)}Change`

function readStamp(event: StampedEvent): Stamp | undefined {
  const origin = event.previousEvent ?? event
  if (origin.src !== 'agent') {
    return undefined
  }
  return {callId: typeof origin.callId === 'string' ? origin.callId : undefined}
}

function withoutFocus<EventParams extends {event: StampedEvent}, Result>(implementations: {
  readonly [name: string]: (params: EventParams) => Result
}) {
  return Object.fromEntries(
    Object.entries(implementations)
      .filter(([name]) => focusMoves.test(name))
      .map(([name, implementation]) => [
        name,
        (params: EventParams) => (readStamp(params.event) ? undefined : implementation(params)),
      ]),
  )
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

function readParts({name, id, root}: {name: string; id: string; root: ParentNode}): Part[] {
  const rootId = `${name}:${id}`
  const escaped = CSS.escape(rootId)
  return Array.from(root.querySelectorAll(`[id="${escaped}"], [id^="${escaped}:"]`))
    .filter((el): el is HTMLElement => el instanceof HTMLElement)
    .map((el) => {
      const key = el.getAttribute('data-value')
      return key === null
        ? {slot: el.getAttribute('data-part') ?? '', el}
        : {slot: el.getAttribute('data-part') ?? '', key, el}
    })
}

function useAgent<Schema extends MachineSchema, Api extends object>({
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
  const defaults = agent.machine.props?.({
    props: {},
    scope: createScope({getRootNode: () => environment().getDocument()}),
  })
  const readDefault = (key: string) => {
    const name = propKey(`default${capitalize(key)}`)
    return name === undefined ? undefined : props[name]
  }
  const fallback = (key: PropKey<Schema>) => {
    const name = propKey(`default${capitalize(key)}`)
    return (name === undefined ? undefined : defaults?.[name]) ?? defaults?.[key]
  }
  const initial = (name: string) => {
    const key = propKey(name)
    return key === undefined ? false : (untrack(() => props[key] ?? readDefault(key)) ?? fallback(key) ?? false)
  }
  const [held, setHeld] = createSignal(createHeldState({keys, initial}))
  const [, machineView] = splitProps(props, [
    'dir',
    'getRootNode',
    'id',
    ...keys.flatMap((key) => agent.props.filter((name) => name === changeName(key))),
  ])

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
    const callback = props[changeName(key)]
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

  function requested(key: PropKey<Schema>, zagDetails: ZagDetails) {
    const event = service.event.current()
    const stamp = readStamp(event)
    const reason = typeof event.type === 'string' && event.type !== '' ? event.type : 'imperative'
    const sourceOf = context?.sourceOf
    const source = resolveSource({
      reason,
      eventSource: sourceOf && (() => sourceOf()),
      cause: stamp ? 'agent' : undefined,
    })
    const value = zagDetails[key]
    const controlled = props[key] !== undefined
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
    const flags = fieldContext
      ? Object.fromEntries(fieldFlags.filter(has).map((flag) => [flag, fieldContext[flag]]))
      : {}
    return {...(ids ? {ids} : {}), ...flags}
  })

  const ownProps = createMemo(() => ({
    id,
    dir: locale().dir,
    getRootNode: environment().getRootNode,
    ...Object.fromEntries(
      keys.flatMap((key) => [
        [key, selectHeldValue(held(), key)],
        [changeName(key), (details: ZagDetails) => requested(key, details)],
      ]),
    ),
  }))

  const machineProps = createMemo(() => mergeProps(fieldProps, machineView, ownProps))

  const service = useMachine(agent.machine, machineProps)

  function agentService(callId: string | undefined): Service<Schema> {
    return {
      getStatus: service.getStatus,
      state: service.state,
      context: service.context,
      send: (event) => service.send({...event, src: 'agent', callId}),
      prop: service.prop,
      get scope() {
        return service.scope
      },
      computed: service.computed,
      refs: service.refs,
      event: service.event,
    }
  }

  const api = createMemo(() => agent.connect(service, normalizeProps))

  const instance: AgentInstance = {
    id,
    name: agent.name,
    get: () => {
      const current = new Map(Object.entries(api()))
      return Object.fromEntries(keys.map((key) => [key, current.get(key)]))
    },
    api: ({callId}) => Object.fromEntries(Object.entries(agent.connect(agentService(callId), normalizeProps))),
    parts: () => readParts({name: agent.name, id, root: service.scope.getRootNode()}),
    options: () => ({}),
  }

  const commitName: CallbackName | undefined = agent.commit
  if (commitName !== undefined) {
    instance.commit = ({key, value}) => props[commitName]?.({[key]: value})
  }

  if (context) {
    const kept = {instance, unwatch: context.registry.watch({instance, definition: agent})}
    onCleanup(() => kept.unwatch())
  }

  return {api, service}
}

export {defineAgent, useAgent, type Agent, type ChangeDetails, type MethodName}
