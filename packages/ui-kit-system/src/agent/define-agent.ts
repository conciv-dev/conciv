import {
  createMemo,
  createRenderEffect,
  createSignal,
  createUniqueId,
  on,
  onCleanup,
  untrack,
  type Accessor,
} from 'solid-js'
import {mergeProps, normalizeProps, useMachine} from '@zag-js/solid'
import {createScope, type Machine, type MachineSchema, type Service} from '@zag-js/core'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {useFieldContext} from '@ark-ui/solid/field'
import {useLocaleContext} from '@ark-ui/solid/locale'
import {useAgentContext} from './agent-context.js'
import {createHeldState, selectHeldValue, transitionHeld, type HeldEffect, type HeldEvent} from './held-machine.js'
import {resolveSource, type ChangeSource} from './modality.js'
import type {AgentDefinition, AgentInstance, Part} from './registry-machine.js'

type MethodName<Api> = {
  [Key in keyof Api]: Api[Key] extends (...args: never[]) => unknown ? Key : never
}[keyof Api] &
  string

type ChangeDetails = {reason: string; source: ChangeSource; cancel(): void}

type FieldIds = {label: string | undefined; control: string | undefined}

type Agent<Schema extends MachineSchema, Api> = AgentDefinition & {
  name: string
  machine: Machine<Schema>
  connect: (service: Service<Schema>, normalize: typeof normalizeProps) => Api
  actions: readonly MethodName<Api>[]
  props: readonly PropertyKey[]
  fieldIds?: (ids: FieldIds) => Record<string, string | undefined>
}

type Stamp = {callId: string | undefined}

const defaultControlled: readonly string[] = ['open', 'value', 'checked']

const fieldFlags: readonly string[] = ['disabled', 'readOnly', 'invalid', 'required']

const focusMoves = /^(focus[A-Z]|setInitialFocus$|setFinalFocus$|trapFocus$|restoreFocus|moveFocus)/

const capitalize = (key: string) => `${key.charAt(0).toUpperCase()}${key.slice(1)}`

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function readStamp(event: unknown): Stamp | undefined {
  if (!isRecord(event)) {
    return undefined
  }
  const origin = isRecord(event.previousEvent) ? event.previousEvent : event
  if (origin.src !== 'agent') {
    return undefined
  }
  return {callId: typeof origin.callId === 'string' ? origin.callId : undefined}
}

function skipFocus<Implementations extends object>(implementations: Implementations | undefined) {
  if (!implementations) {
    return implementations
  }
  return new Proxy(implementations, {
    get(target, key) {
      const implementation: unknown = Reflect.get(target, key)
      if (typeof key !== 'string' || typeof implementation !== 'function' || !focusMoves.test(key)) {
        return implementation
      }
      return (params: {event: unknown}) =>
        readStamp(params.event) ? undefined : Reflect.apply(implementation, undefined, [params])
    },
  })
}

function defineAgent<Schema extends MachineSchema, Api>(definition: Agent<Schema, Api>): Agent<Schema, Api> {
  const implementations = definition.machine.implementations
  const machine: Machine<Schema> = implementations
    ? {
        ...definition.machine,
        implementations: {
          ...implementations,
          actions: skipFocus(implementations.actions),
          effects: skipFocus(implementations.effects),
        },
      }
    : definition.machine
  return {...definition, machine}
}

function readParts({name, id, root}: {name: string; id: string; root: ParentNode}): Part[] {
  const rootId = `${name}:${id}`
  return Array.from(root.querySelectorAll(`[data-scope="${name}"][id]`))
    .filter((el): el is HTMLElement => el instanceof HTMLElement)
    .filter((el) => el.id === rootId || el.id.startsWith(`${rootId}:`))
    .map((el) => {
      const key = el.getAttribute('data-value')
      return key === null
        ? {slot: el.getAttribute('data-part') ?? '', el}
        : {slot: el.getAttribute('data-part') ?? '', key, el}
    })
}

function useAgent<Schema extends MachineSchema, Api>({
  agent,
  props,
  changes,
}: {
  agent: Agent<Schema, Api>
  props: Partial<Schema['props']>
  changes?: object
}): Accessor<Api> {
  const locale = useLocaleContext()
  const environment = useEnvironmentContext()
  const field = useFieldContext()
  const context = useAgentContext()
  const read = (key: string): unknown => Reflect.get(props, key)
  const has = (key: string) => agent.props.includes(key)
  const ownId = untrack(() => read('id'))
  const id = typeof ownId === 'string' ? ownId : createUniqueId()
  const keys = (agent.controlled ?? defaultControlled).filter(has)
  const defaults: unknown = agent.machine.props?.({
    props: {},
    scope: createScope({getRootNode: () => environment().getDocument()}),
  })
  const fallback = (key: string): unknown =>
    isRecord(defaults) ? (defaults[`default${capitalize(key)}`] ?? defaults[key]) : undefined
  const initial = (key: string) =>
    untrack(() => read(key) ?? read(`default${capitalize(key)}`)) ?? fallback(key) ?? false
  const [held, setHeld] = createSignal(createHeldState({keys, initial}))

  function dispatch(event: HeldEvent) {
    const {state, effects} = transitionHeld(untrack(held), event)
    setHeld(state)
    effects.forEach(run)
  }

  function run(effect: HeldEffect) {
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
    callApp(effect)
  }

  function callApp({key, zagDetails, details}: Extract<HeldEffect, {type: 'callApp'}>) {
    const name = `on${capitalize(key)}Change`
    const callback: unknown = changes ? Reflect.get(changes, name) : read(name)
    const state = {canceled: false}
    const cancel = () => {
      if (state.canceled) {
        return
      }
      state.canceled = true
      dispatch({type: 'canceled', key})
      context?.registry.cancel({id, key, source: details.source})
    }
    if (typeof callback === 'function') {
      Reflect.apply(callback, undefined, [zagDetails, {reason: details.reason, source: details.source, cancel}])
    }
    if (!state.canceled) {
      dispatch({type: 'settled', key})
    }
  }

  function requested(key: string, zagDetails: object) {
    const event = service.event.current()
    const stamp = readStamp(event)
    const reason = typeof event.type === 'string' && event.type !== '' ? event.type : 'imperative'
    const sourceOf = context?.sourceOf
    const source = resolveSource({
      reason,
      eventSource: sourceOf && (() => sourceOf()),
      cause: stamp ? 'agent' : undefined,
    })
    const value: unknown = Reflect.get(zagDetails, key)
    const controlled = read(key) !== undefined
    dispatch(
      stamp?.callId === undefined
        ? {type: 'requested', key, value, zagDetails, reason, source, controlled}
        : {type: 'requested', key, value, zagDetails, reason, source, controlled, callId: stamp.callId},
    )
  }

  for (const key of keys) {
    createRenderEffect(
      on(
        () => read(key),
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
      ? Object.fromEntries(fieldFlags.filter(has).map((flag) => [flag, Reflect.get(fieldContext, flag)]))
      : {}
    return {...(ids ? {ids} : {}), ...flags, dir: locale().dir, getRootNode: environment().getRootNode}
  })

  const controlledProps = createMemo(() => ({
    id,
    ...Object.fromEntries(
      keys.flatMap((key) => [
        [key, selectHeldValue(held(), key)],
        [`on${capitalize(key)}Change`, (details: object) => requested(key, details)],
      ]),
    ),
  }))

  const machineProps = createMemo(() => mergeProps(fieldProps, props, controlledProps))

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
      const current: unknown = api()
      return Object.fromEntries(keys.map((key) => [key, isRecord(current) ? current[key] : undefined]))
    },
    api: ({callId}) => {
      const current: unknown = agent.connect(agentService(callId), normalizeProps)
      return isRecord(current) ? current : {}
    },
    parts: () => readParts({name: agent.name, id, root: service.scope.getRootNode()}),
    options: () => ({}),
  }

  if (context) {
    const kept = {instance, unwatch: context.registry.watch({instance, definition: agent})}
    onCleanup(() => kept.unwatch())
  }

  return api
}

export {defineAgent, useAgent, type Agent, type ChangeDetails, type MethodName}
