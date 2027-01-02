import {readReason} from './reasons.js'
import {isHTMLElement} from '../realm.js'
import type {ArgsSchema} from './args.js'
import {createNormalizer} from '@zag-js/types'
import type {AnatomyPart} from '@zag-js/anatomy'
import {useAgentContext} from './agent-context.js'
import {useFieldContext} from '@ark-ui/solid/field'
import {useLocaleContext} from '@ark-ui/solid/locale'
import {parse as parseColor} from '@zag-js/color-picker'
import {useFieldsetContext} from '@ark-ui/solid/fieldset'
import type {AgentInstance, Part} from './registry-machine.js'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {type DescribedAnatomy, readAnatomy} from './anatomy.js'
import {type ChangeSource, inputSource, resolveSource, withSource} from './modality.js'
import {mergeProps, normalizeProps, type PropTypes, useMachine as useZagMachine} from '@zag-js/solid'
import {createScope, type Machine, type MachineSchema, type Params, type Service} from '@zag-js/core'
import {readPrimitiveActions, readPrimitiveHeld, readPrimitiveName, withPrimitiveActions} from './primitives.js'
import {
  createMemo,
  createRenderEffect,
  createSignal,
  createUniqueId,
  on,
  onCleanup,
  splitProps,
  untrack,
} from 'solid-js'
import {
  createHeldState,
  type HeldDetails,
  type HeldEffect,
  type HeldEvent,
  selectHeldValue,
  transitionHeld,
} from './held-machine.js'

type MethodName<Api> = {
  [Key in keyof Api]: Api[Key] extends (...args: never[]) => unknown ? Key : never
}[keyof Api] &
  string

type CommitDetails = {reason: string; event?: Event; source: ChangeSource}

type ChangeDetails = CommitDetails & {cancel: () => void; readonly canceled: boolean}

type ChangeCallback = {call(details: object, change?: ChangeDetails | CommitDetails): void}['call']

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

type FieldFlag = 'disabled' | 'readOnly' | 'invalid' | 'required'

type PartIds = {id?: string | undefined; 'data-part'?: string | undefined}

type PartProps = (...args: never[]) => PartIds

type AgentApi = {
  getRootProps?: PartProps
  getContentProps?: PartProps
  getInputProps?: PartProps
  getTextareaProps?: PartProps
}

type AgentPackage<Schema extends MachineSchema, Api extends object> = {
  readonly machine: Machine<Schema>
  readonly connect: (service: Service<Schema>, normalize: typeof normalizeProps) => Api
  readonly anatomy: {build: () => Record<string, AnatomyPart>}
  readonly described?: DescribedAnatomy
  readonly props: readonly PropKey<Schema>[]
}

type AgentKey<Api> = {
  readonly actions?: readonly MethodName<Api>[] | {readonly [Name in MethodName<Api>]?: ArgsSchema | null}
  readonly closed?: boolean
  readonly items?: (api: Api) => unknown
  readonly reveals?: boolean
  readonly shown?: (state: Record<string, unknown>) => boolean
  readonly secret?: boolean
}

type FieldWiring =
  | {readonly from: 'field'; readonly ids: (ids: {label: string; control: string}) => Record<string, string>}
  | {readonly from: 'fieldset'}

type AgentCall = {readonly callId: string | undefined; readonly reason?: 'imperative'}

type EventFields = {readonly [key: string]: unknown; readonly agentCall?: AgentCall | undefined}

type StampedEvent = EventFields & {readonly previousEvent?: EventFields | undefined}

type ZagDetails = {readonly [key: string]: unknown}

type Handling = {event: Event | undefined; outside: Event | undefined; cause: Event | undefined}

type RecordingService<Schema extends MachineSchema> = Service<Schema> & {normalize: typeof normalizeProps}

const defaultControlled: readonly string[] = ['open', 'value', 'checked']

const fieldFlags: readonly FieldFlag[] = ['disabled', 'readOnly', 'invalid', 'required']

const fieldsetFlags: readonly ('disabled' | 'invalid')[] = ['disabled', 'invalid']

const labelAndInput: FieldWiring = {from: 'field', ids: (ids) => ({label: ids.label, input: ids.control})}

const labelAndHiddenInput: FieldWiring = {from: 'field', ids: (ids) => ({label: ids.label, hiddenInput: ids.control})}

const fieldWiring: Readonly<Partial<Record<string, FieldWiring>>> = {
  checkbox: labelAndHiddenInput,
  switch: labelAndHiddenInput,
  'pin-input': labelAndHiddenInput,
  'tags-input': labelAndHiddenInput,
  combobox: labelAndInput,
  'number-input': labelAndInput,
  'color-picker': labelAndInput,
  editable: labelAndInput,
  select: {from: 'field', ids: (ids) => ({label: ids.label, hiddenSelect: ids.control})},
  'password-input': {from: 'field', ids: (ids) => ({input: ids.control})},
  input: {from: 'field', ids: (ids) => ({root: ids.control})},
  textarea: {from: 'field', ids: (ids) => ({root: ids.control})},
  'radio-group': {from: 'fieldset'},
}

const readApiValue = (api: object, key: string): unknown => Reflect.get(api, key)

const numberState = (api: object): Record<string, unknown> => {
  const valueAsNumber = readApiValue(api, 'valueAsNumber')
  return typeof valueAsNumber === 'number' ? {value: Number.isNaN(valueAsNumber) ? null : valueAsNumber} : {}
}

const actionState = (api: object) => ({pending: readApiValue(api, 'pending'), error: readApiValue(api, 'error')})

const stateReaders: Readonly<Partial<Record<string, (api: object) => Record<string, unknown>>>> = {
  button: actionState,
  editor: actionState,
  'number-input': numberState,
  'pin-input': (api) => ({value: readApiValue(api, 'valueAsString')}),
  'color-picker': (api) => {
    const text = readApiValue(api, 'valueAsString')
    return typeof text === 'string' ? {value: parseColor(text).toString('hex')} : {}
  },
  splitter: (api) => {
    const getSizes = readApiValue(api, 'getSizes')
    return typeof getSizes === 'function' ? {layout: getSizes()} : {}
  },
}

const focusMoves = /^(focus[A-Z]|setInitialFocus$|setFinalFocus$|trapFocus$|restoreFocus|moveFocus)/

const unbounded = (value: unknown) =>
  typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) === Number.MAX_SAFE_INTEGER)

const capitalize = (key: string) => `${key.charAt(0).toUpperCase()}${key.slice(1)}`

const changeName = (key: string): CallbackName => `on${capitalize(key)}Change`

function readStamp(event: StampedEvent): AgentCall | undefined {
  return (event.previousEvent ?? event).agentCall
}

const isEvent = (value: unknown): value is Event =>
  typeof value === 'object' && value !== null && 'isTrusted' in value && 'type' in value

function readDomEvent(event: StampedEvent): Event | undefined {
  const own = event.domEvent
  const previous = event.previousEvent?.domEvent
  return isEvent(own) ? own : isEvent(previous) ? previous : undefined
}

const outsideCallbacks: readonly CallbackName[] = ['onEscapeKeyDown', 'onInteractOutside']

const dismissals: readonly string[] = ['LAYER.ESCAPE', 'LAYER.INTERACT_OUTSIDE', 'INTERACT_OUTSIDE']

const isDismissal = (event: StampedEvent) =>
  event.src === 'interact-outside' || (typeof event.type === 'string' && dismissals.includes(event.type))

function outsideEvent(event: Event) {
  const detail = 'detail' in event ? event.detail : undefined
  return typeof detail === 'object' && detail !== null && 'originalEvent' in detail && isEvent(detail.originalEvent)
    ? detail.originalEvent
    : event
}

type NormalizerProps = Parameters<Parameters<typeof createNormalizer>[0]>[0]

const isHandler = (key: string, value: unknown): value is (event: Event) => unknown =>
  typeof value === 'function' && /^on[A-Z]/.test(key)

function recordingHandler(handler: (event: Event) => unknown, handling: Handling) {
  return (event: Event) => {
    const outer = handling.event
    handling.event = event
    try {
      return handler(event)
    } finally {
      handling.event = outer
    }
  }
}

function recordEvents(props: NormalizerProps, handling: Handling): NormalizerProps {
  for (const key in props) {
    const value: unknown = props[key]
    if (isHandler(key, value)) {
      props[key] = recordingHandler(value, handling)
    }
  }
  return props
}

function recordingNormalizer(handling: Handling): typeof normalizeProps {
  return createNormalizer<PropTypes>((props) => recordEvents(normalizeProps.element(props), handling))
}

function toHeldDetails({
  reason,
  source,
  callId,
}: {
  reason: string
  source: ChangeSource
  callId: string | undefined
}): HeldDetails {
  return callId === undefined ? {reason, source} : {reason, source, callId}
}

function toCommitDetails(details: HeldDetails, event: Event | undefined): CommitDetails {
  return event === undefined
    ? {reason: details.reason, source: details.source}
    : {reason: details.reason, event, source: details.source}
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

function withFocusSkipped<Schema extends MachineSchema>(machine: Machine<Schema>): Machine<Schema> {
  const implementations = machine.implementations
  return implementations ? {...machine, implementations: skipFocus(implementations)} : machine
}

function ownPart(read: PartProps | undefined) {
  const props = read && read.length === 0 ? read() : undefined
  return {slot: props?.['data-part'] ?? '', id: props?.id}
}

function readPart(el: HTMLElement, slot: string): Part {
  const key = el.getAttribute('data-value')
  return key === null ? {slot, el} : {slot, key, el}
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isGetter = (value: unknown): value is () => unknown => typeof value === 'function' && value.length === 0

function readSlots(api: object) {
  const slots = new Map<string, string>()
  for (const [name, read] of Object.entries(api)) {
    const props: unknown = /^get\w+Props$/.test(name) && isGetter(read) ? read() : undefined
    const id = isRecord(props) ? props.id : undefined
    const slot = isRecord(props) ? props['data-part'] : undefined
    if (typeof id === 'string' && typeof slot === 'string') {
      slots.set(id, slot)
    }
  }
  return slots
}

function readParts({
  owned,
  slots,
  scope,
  selector,
}: {
  owned: readonly {slot: string; id: string | undefined}[]
  slots: ReadonlyMap<string, string>
  scope: Service<MachineSchema>['scope']
  selector: string
}): Part[] {
  const slotOf = (el: Element) => slots.get(el.id) ?? el.getAttribute('data-part') ?? ''
  const containers = owned.flatMap(({slot, id}) => {
    const el = id === undefined ? null : scope.getById(id)
    return isHTMLElement(el) ? [{slot, el}] : []
  })
  const owner = scope.id
  const owners =
    owner === undefined ? [] : [...scope.getRootNode().querySelectorAll(`[data-ownedby="${CSS.escape(owner)}"]`)]
  const ownedBy = owners.flatMap((el) => (isHTMLElement(el) ? [{slot: slotOf(el), el}] : []))
  const found = [...containers, ...ownedBy]
  const parts = found.filter((part, index) => found.findIndex((each) => each.el === part.el) === index)
  const elements = new Set<Element>(parts.map((part) => part.el))
  for (const {el: container} of parts.slice()) {
    for (const el of container.querySelectorAll(selector)) {
      if (isHTMLElement(el) && !elements.has(el)) {
        elements.add(el)
        parts.push({slot: slotOf(el), el})
      }
    }
  }
  return parts.map(({slot, el}) => readPart(el, slot))
}

function useMachine<Schema extends MachineSchema, Api extends AgentApi>({
  machine: zag,
  props,
  agent: agentKey,
}: {
  machine: AgentPackage<Schema, Api>
  props: AgentProps<Schema['props']>
  agent?: AgentKey<Api>
}): RecordingService<Schema> {
  const {name, selector} = readAnatomy(zag)
  const wiring = fieldWiring[name]
  const machine = withFocusSkipped(zag.machine)
  const locale = useLocaleContext()
  const environment = useEnvironmentContext()
  const field = useFieldContext()
  const fieldset = useFieldsetContext()
  const context = useAgentContext()
  const propKey = (prop: string) => zag.props.find((key) => key === prop)
  const has = (prop: string) => propKey(prop) !== undefined
  const ownId = untrack(() => props.id)
  const id = typeof ownId === 'string' ? ownId : createUniqueId()
  const heldKeys = readPrimitiveHeld(name)
  const exposed = (key: string) => heldKeys.find((each) => each.key === key)?.as ?? key
  const internal = (key: string) => heldKeys.find((each) => each.as === key)?.key ?? key
  const callbackName = (key: string): CallbackName =>
    heldKeys.find((each) => each.key === key)?.change ?? changeName(key)
  const keys = [...defaultControlled, ...heldKeys.map((each) => each.key)].flatMap((key) =>
    has(key) && has(callbackName(key)) ? zag.props.filter((each) => each === key) : [],
  )
  const propNames: readonly string[] = zag.props
  const ownCommitName = propNames.find((prop): prop is CallbackName =>
    keys.some((key) => prop === `on${capitalize(key)}ChangeEnd` || prop === `on${capitalize(key)}Commit`),
  )
  const heldCommit = heldKeys.find(
    (each) => each.commit !== undefined && keys.some((key) => key === each.key) && has(each.commit),
  )
  const commitName = propNames.find((prop): prop is CallbackName => prop === heldCommit?.commit) ?? ownCommitName
  const commits = keys.filter(
    (key) =>
      commitName?.startsWith(`on${capitalize(key)}`) || (heldCommit?.key === key && commitName === heldCommit.commit),
  )
  const machineDefaults = machine.props?.({
    props: untrack(() => ({...props, id})),
    scope: createScope({getRootNode: () => environment().getDocument()}),
  })
  const readDefault = (key: string) => {
    const defaultName = propKey(`default${capitalize(key)}`)
    return defaultName === undefined ? undefined : props[defaultName]
  }
  const fallback = (key: PropKey<Schema>) => {
    const defaultName = propKey(`default${capitalize(key)}`)
    return (defaultName === undefined ? undefined : machineDefaults?.[defaultName]) ?? machineDefaults?.[key]
  }
  const initial = (prop: string) => {
    const key = propKey(prop)
    return key === undefined ? undefined : (untrack(() => props[key] ?? readDefault(key)) ?? fallback(key))
  }
  const readShown = (source: object, key: string, raw: unknown) => {
    const shown = stateReaders[name]?.(source)
    const named = exposed(key)
    return shown && named in shown ? shown[named] : raw
  }
  const [held, setHeld] = createSignal(createHeldState({keys, initial}))
  const [, machineView] = splitProps(props, [
    'dir',
    'getRootNode',
    'id',
    ...keys.flatMap((key) => zag.props.filter((prop) => prop === callbackName(key))),
    ...zag.props.filter((prop) => prop === commitName),
  ])
  const controlledKeys = createMemo(() => keys.filter((key) => props[key] !== undefined))
  const changeCallbacks = createMemo(() => keys.map((key) => ({key, callback: props[callbackName(key)]})))
  const commitCallback = createMemo(() => (commitName === undefined ? undefined : props[commitName]))
  const life = {destroying: false}
  const lastChange = new Map<string, ZagDetails>()
  const zagCommitted: {callId: string | undefined; keys: Set<string>} = {callId: undefined, keys: new Set()}
  const handling: Handling = {event: undefined, outside: undefined, cause: undefined}
  const normalize = recordingNormalizer(handling)
  const changeSource = inputSource(environment().getDocument())

  function dispatch(event: HeldEvent) {
    const {state, effects} = transitionHeld(untrack(held), event)
    const synced = effects.find((effect) => effect.type === 'synced')
    if (synced) {
      withCause(synced.details, () => setHeld(state))
    } else {
      setHeld(state)
    }
    effects.forEach(run)
  }

  function run(effect: HeldEffect) {
    if (effect.type === 'report') {
      context?.registry.report({
        id,
        key: exposed(effect.key),
        value: effect.value,
        previous: effect.previous,
        details: effect.details,
      })
      return
    }
    if (effect.type === 'store') {
      withCause(effect.details, () => dispatch({type: 'stored', key: effect.key, value: effect.value}))
      return
    }
    if (effect.type === 'cancel') {
      context?.registry.cancel({id, key: exposed(effect.key), source: effect.details.source})
      return
    }
    if (effect.type === 'callApp') {
      callApp(effect)
    }
  }

  function withCause<Result>(details: HeldDetails, body: () => Result) {
    if (!context) {
      return withSource(details.source, body)
    }
    const {callId} = details
    const wrapped =
      details.source === 'agent'
        ? [...context.registry.read().entries.values()].reduce((inner, entry) => {
            const instance = entry.instance.deref()
            return instance ? () => instance.within({callId, run: inner}) : inner
          }, body)
        : body
    return withSource(details.source, wrapped)
  }

  function callApp({key, details, zagDetails}: {key: string; details: HeldDetails; zagDetails: object}) {
    const callback = untrack(changeCallbacks).find((entry) => entry.key === key)?.callback
    const flag = {canceled: false}
    const change: ChangeDetails = {
      ...toCommitDetails(details, handling.cause),
      cancel: () => {
        flag.canceled = true
      },
      get canceled() {
        return flag.canceled
      },
    }
    const threw = {failed: false}
    try {
      withCause(details, () => callback?.(zagDetails, change))
    } catch (error) {
      if (details.source !== 'agent' || !context) {
        dispatch({type: 'abandoned', key})
        throw error
      }
      context.registry.fail({id, error})
      threw.failed = true
    }
    dispatch({type: 'settled', key, canceled: threw.failed || change.canceled})
  }

  function readCause() {
    const event = service.event.current()
    const stamp = readStamp(event)
    const dismissal = isDismissal(event)
    const escaped = dismissal && event.focusVisible === true
    const outside = dismissal ? handling.outside : undefined
    if (dismissal) {
      handling.outside = undefined
    }
    const domEvent = readDomEvent(event) ?? (escaped ? undefined : outside)
    const reason = stamp?.reason ?? (escaped ? 'escape-key' : readReason({name, event, domEvent}))
    const source: ChangeSource = stamp
      ? 'agent'
      : escaped
        ? resolveSource(reason, () => 'keyboard')
        : changeSource(reason, domEvent)
    noteStamp(stamp)
    return {
      stamp,
      details: toHeldDetails({reason, source, callId: stamp?.callId}),
      event: stamp ? undefined : domEvent,
    }
  }

  function noteStamp(stamp: AgentCall | undefined) {
    if (stamp && stamp.callId !== zagCommitted.callId) {
      zagCommitted.callId = stamp.callId
      zagCommitted.keys.clear()
    }
  }

  function committing(zagDetails: ZagDetails) {
    if (life.destroying) {
      return
    }
    const {stamp, details, event} = readCause()
    withCause(details, () => untrack(commitCallback)?.(zagDetails, toCommitDetails(details, event)))
    for (const key of commits) {
      if (stamp) {
        zagCommitted.keys.add(key)
      }
      context?.registry.settle({id, key: exposed(key), value: readShown(zagDetails, key, zagDetails[key]), details})
    }
  }

  function requested(
    key: PropKey<Schema>,
    zagDetails: ZagDetails,
    {details, event}: {details: HeldDetails; event?: Event | undefined} = readCause(),
  ) {
    lastChange.set(key, zagDetails)
    const controlled = untrack(controlledKeys).includes(key)
    const outer = handling.cause
    handling.cause = event
    try {
      const shown = {
        value: readShown(zagDetails, key, zagDetails[key]),
        previous: readShown(untrack(api), key, selectHeldValue(untrack(held), key)),
      }
      dispatch({type: 'requested', key, value: zagDetails[key], shown, zagDetails, details, controlled})
    } finally {
      handling.cause = outer
    }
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

  function fieldsetProps() {
    const fieldsetContext = fieldset?.()
    if (!fieldsetContext) {
      return {}
    }
    const flags: Partial<Record<FieldFlag, boolean>> = {}
    for (const flag of fieldsetFlags.filter(has)) {
      flags[flag] = fieldsetContext[flag]
    }
    return {ids: {label: fieldsetContext.ids.legend}, ...flags}
  }

  function fieldContextProps() {
    const fieldContext = field?.()
    if (!fieldContext) {
      return {}
    }
    const flags: Partial<Record<FieldFlag, boolean>> = {}
    for (const flag of fieldFlags.filter(has)) {
      flags[flag] = fieldContext[flag]
    }
    const ids =
      wiring?.from === 'field' ? wiring.ids({label: fieldContext.ids.label, control: fieldContext.ids.control}) : {}
    return {ids, ...flags}
  }

  const noteOutside = (event: Event) => {
    handling.outside = outsideEvent(event)
  }
  const outsideRecorders: Record<CallbackName, ((event: Event) => void) | undefined> = {}
  for (const recorder of outsideCallbacks) {
    if (has(recorder)) {
      outsideRecorders[recorder] = noteOutside
    }
  }

  const fieldProps = createMemo(() =>
    wiring?.from === 'fieldset' ? fieldsetProps() : wiring?.from === 'field' ? fieldContextProps() : {},
  )

  const ownProps = createMemo(() => {
    const values: Partial<Record<PropKey<Schema>, unknown>> = {}
    const handlers: Record<CallbackName, ((details: ZagDetails) => void) | undefined> = {}
    for (const key of keys) {
      values[key] = selectHeldValue(held(), key)
      handlers[callbackName(key)] = (details) => requested(key, details)
    }
    if (commitName !== undefined) {
      handlers[commitName] = committing
    }
    const ownDir = props.dir
    const dir = ownDir === 'ltr' || ownDir === 'rtl' ? ownDir : locale().dir
    return {...values, ...handlers, ...outsideRecorders, id, dir, getRootNode: environment().getRootNode}
  })

  const service = useZagMachine(machine, () => mergeProps(fieldProps, machineView, ownProps))

  onCleanup(() => {
    life.destroying = true
  })

  const agentWindow: {open: boolean; callId: string | undefined} = {open: false, callId: undefined}

  function stampedService(stamp: () => AgentCall | undefined): RecordingService<Schema> {
    return {
      getStatus: service.getStatus,
      state: service.state,
      context: service.context,
      send: (event) => {
        const agentCall = stamp()
        const domEvent = handling.event
        service.send({...event, ...(agentCall ? {agentCall} : {}), ...(domEvent ? {domEvent} : {})})
      },
      normalize,
      prop: service.prop,
      get scope() {
        return service.scope
      },
      computed: service.computed,
      refs: service.refs,
      event: service.event,
    }
  }

  const agentService = (callId: string | undefined) => stampedService(() => ({callId, reason: 'imperative'}))

  const windowService = stampedService(() => (agentWindow.open ? {callId: agentWindow.callId} : undefined))

  const api = createMemo(() => zag.connect(windowService, normalize))

  if (keys.some((key) => selectHeldValue(untrack(held), key) === undefined)) {
    const started = untrack(api)
    setHeld(
      createHeldState({
        keys,
        initial: (key) => selectHeldValue(untrack(held), key) ?? readApiValue(started, key) ?? null,
      }),
    )
  }

  const instance: AgentInstance = {
    id,
    name: readPrimitiveName(name),
    get: () => {
      const current = api()
      const state: Record<string, unknown> = {}
      for (const key of zag.props) {
        const value: unknown = service.prop(key)
        if (typeof value !== 'function' && !unbounded(value)) {
          state[key] = value
        }
      }
      for (const key of keys) {
        state[exposed(key)] = readApiValue(current, key)
      }
      return {...state, ...stateReaders[name]?.(current)}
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
    api: ({callId}) => withPrimitiveActions(name, zag.connect(agentService(callId), normalizeProps)),
    parts: () => {
      const current = api()
      return readParts({
        owned: [current.getRootProps, current.getContentProps, current.getInputProps, current.getTextareaProps].map(
          ownPart,
        ),
        slots: readSlots(current),
        scope: service.scope,
        selector,
      })
    },
  }

  if (commitName !== undefined) {
    instance.commit = ({key: exposedKey, value, details}) => {
      const key = internal(exposedKey)
      if (zagCommitted.keys.delete(key) || life.destroying) {
        return
      }
      const holds = untrack(api)
      const shape = Object.keys(lastChange.get(key) ?? {[key]: value})
      const zagDetails = Object.fromEntries(shape.map((prop) => [prop, readApiValue(holds, prop)]))
      withCause(details, () => untrack(commitCallback)?.(zagDetails, toCommitDetails(details, undefined)))
    }
  }

  if (context) {
    const kept = {
      instance,
      unwatch: context.registry.watch({
        instance,
        definition: {
          ...agentKey,
          actions: readPrimitiveActions(name, agentKey?.actions),
          controlled: keys.map(exposed),
          commits: commits.map(exposed),
          owner: context.owner,
        },
      }),
    }
    onCleanup(() => kept.unwatch())
  }

  return windowService
}

function escapeEvent(name: string, domEvent: KeyboardEvent) {
  switch (name) {
    case 'combobox':
      return {type: 'LAYER.ESCAPE', src: 'escape-key', domEvent}
    case 'color-picker':
      return {type: 'INTERACT_OUTSIDE', focusVisible: true, domEvent}
    case 'floating-panel':
      return {type: 'ESCAPE', domEvent}
    case 'tooltip':
      return {type: 'close', src: 'keydown.escape', domEvent}
    default:
      return {type: 'CLOSE', src: 'interact-outside', restoreFocus: true, focusVisible: true, domEvent}
  }
}

function connectLayer<Schema extends MachineSchema, Api extends object>(
  machine: AgentPackage<Schema, Api>,
  service: RecordingService<Schema>,
) {
  const option = (name: string): unknown => {
    const key = machine.props.find((prop) => prop === name)
    return key === undefined ? undefined : service.prop(key)
  }
  const onEscapeKeyDown = option('onEscapeKeyDown')
  return {
    ...machine.connect(service, service.normalize),
    closeOnEscape: option('closeOnEscape') !== false,
    onEscapeKeyDown: (event: KeyboardEvent) => {
      if (typeof onEscapeKeyDown === 'function') onEscapeKeyDown(event)
    },
    dismissOnEscape: (event: KeyboardEvent) => service.send(escapeEvent(readAnatomy(machine).name, event)),
  }
}

export {connectLayer, useMachine, type ChangeDetails, type CommitDetails}
