import {
  createContext,
  createMemo,
  createUniqueId,
  mergeProps,
  onCleanup,
  useContext,
  type Accessor,
  type ParentProps,
} from 'solid-js'
import {useMachine} from '@zag-js/solid'
import type {Machine, MachineSchema, Service} from '@zag-js/core'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {useLocaleContext} from '@ark-ui/solid/locale'
import {useFieldContext} from '@ark-ui/solid/field'
import {computeAccessibleName} from 'dom-accessibility-api'
import {z} from 'zod'

type AgentItem = {value: string; label: string}

type AgentAction = {run: (args: unknown[]) => string | undefined}

type AgentSurface = {
  kind: string
  element: () => Element | null | undefined
  named?: () => Element | null | undefined
  state: () => Record<string, unknown>
  actions: Record<string, AgentAction>
  items?: () => AgentItem[]
  closed?: boolean
  secret?: () => boolean
}

export type AgentComponent = {
  ref: string
  kind: string
  label?: string
  owner?: string
  actions: string[]
  items?: AgentItem[]
  [state: string]: unknown
}

export type AgentChange = {
  ref: string
  kind: string
  label?: string
  owner?: string
  key: string
  value: unknown
  source: string
}

export type AgentStep = {ref: string; action: string; args?: unknown[]}

export type AgentResult = {
  ok: boolean
  steps: {step: number; ref: string}[]
  error?: {step: number; message: string}
}

export type AgentRegistry = {
  snapshot: () => AgentComponent[]
  act: (input: {steps: AgentStep[]}) => AgentResult
  subscribe: (listener: (change: AgentChange) => void) => () => void
}

type Registry = AgentRegistry & {
  register: (
    surface: AgentSurface,
    owner: string | undefined,
  ) => {
    report: (key: string, value: unknown, source: string) => void
    withdraw: () => void
  }
}

type Entry = {ref: string; surface: AgentSurface; owner: string | undefined}

const REDACTED = '[redacted]'

export function agentAction<Schema extends z.ZodTuple>(
  args: Schema,
  run: (...args: z.output<Schema>) => unknown,
): AgentAction {
  return {
    run: (input) => {
      const parsed = args.safeParse(input)
      if (!parsed.success) return z.prettifyError(parsed.error)
      run(...parsed.data)
      return undefined
    },
  }
}

export function collectionItems<Item>(collection: {
  items: Item[]
  getItemValue: (item: Item) => string | null
  stringifyItem: (item: Item) => string | null
}): AgentItem[] {
  return collection.items.map((item) => ({
    value: collection.getItemValue(item) ?? '',
    label: collection.stringifyItem(item) ?? '',
  }))
}

function fold(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

function labelFor(entry: Entry) {
  const element = (entry.surface.named ?? entry.surface.element)()
  return (element && computeAccessibleName(element)) || undefined
}

function shown(entry: Entry) {
  const element = entry.surface.element()
  return element?.isConnected === true && element.checkVisibility()
}

function actionsFor(entry: Entry) {
  return entry.surface.state().disabled === true ? [] : Object.keys(entry.surface.actions)
}

function describe(entry: Entry): AgentComponent {
  const state = entry.surface.state()
  const secret = entry.surface.secret?.() === true
  const component: AgentComponent = {
    ref: entry.ref,
    kind: entry.surface.kind,
    actions: actionsFor(entry),
    ...state,
    ...(secret && state.value !== undefined ? {value: REDACTED} : {}),
  }
  const label = labelFor(entry)
  if (label) component.label = label
  if (entry.owner) component.owner = entry.owner
  const items = entry.surface.items?.()
  if (items) component.items = items
  return component
}

function named(entry: Entry) {
  return `${labelFor(entry) ?? entry.surface.kind} (${entry.ref})`
}

type Outcome<T> = {ok: true; value: T} | {ok: false; refused: string}

function done<T>(value: T): Outcome<T> {
  return {ok: true, value}
}

function refuse<T>(refused: string): Outcome<T> {
  return {ok: false, refused}
}

function itemValue(entry: Entry, given: string): Outcome<string> {
  const items = entry.surface.items?.() ?? []
  const byValue = items.find((item) => item.value === given)
  if (byValue) return done(byValue.value)
  const byLabel = items.filter((item) => fold(item.label) === fold(given))
  const [only] = byLabel
  if (only && byLabel.length === 1) return done(only.value)
  if (byLabel.length > 1)
    return refuse(
      `"${given}" names ${byLabel.length} items in ${named(entry)}: ${byLabel.map((item) => item.value).join(', ')}. Use a value.`,
    )
  return refuse(
    `No item "${given}" in ${named(entry)}. Its items: ${items.map((item) => item.label).join(', ') || 'none'}.`,
  )
}

function itemArgs(entry: Entry, args: unknown[]): Outcome<unknown[]> {
  const [first, ...rest] = args
  if (!entry.surface.closed) return done(args)
  const given = typeof first === 'string' ? [first] : first
  if (!Array.isArray(given) || !given.every((value) => typeof value === 'string')) return done(args)
  const values: string[] = []
  for (const value of given) {
    const resolved = itemValue(entry, value)
    if (!resolved.ok) return resolved
    values.push(resolved.value)
  }
  return done([typeof first === 'string' ? values[0] : values, ...rest])
}

function createAgentRegistry(): Registry {
  const entries = new Map<string, Entry>()
  const listeners = new Set<(change: AgentChange) => void>()
  let count = 0

  const visible = () => [...entries.values()].filter(shown)

  const find = (step: AgentStep): Outcome<Entry> => {
    const byRef = entries.get(step.ref)
    if (byRef && shown(byRef)) return done(byRef)
    const all = visible()
    const matches = all.filter((entry) => fold(labelFor(entry) ?? '') === fold(step.ref))
    const taking = matches.filter((entry) => actionsFor(entry).includes(step.action))
    const [only] = taking.length === 1 ? taking : matches
    if (only && (matches.length === 1 || taking.length === 1)) return done(only)
    if (matches.length > 1)
      return refuse(
        `"${step.ref}" names ${matches.length} components: ${matches.map((entry) => `${entry.ref} ${labelFor(entry)}`).join(', ')}. Use a ref.`,
      )
    return refuse(
      `No component "${step.ref}" on the page. Its labels: ${all.map((entry) => labelFor(entry) ?? entry.ref).join(', ') || 'none'}.`,
    )
  }

  const run = (step: AgentStep): Outcome<string> => {
    const found = find(step)
    if (!found.ok) return found
    const entry = found.value
    const actions = actionsFor(entry)
    const chosen = entry.surface.actions[step.action]
    if (!chosen || !actions.includes(step.action))
      return refuse(
        `${entry.surface.kind} ${entry.ref} takes no ${step.action} now. It takes: ${actions.join(', ') || 'nothing'}.`,
      )
    const args = itemArgs(entry, step.args ?? [])
    if (!args.ok) return args
    const refused = chosen.run(args.value)
    if (refused) return refuse(`${step.action} on ${named(entry)} takes other arguments: ${refused}`)
    return done(entry.ref)
  }

  return {
    snapshot: () => visible().map(describe),
    act: (input) => {
      const steps: AgentResult['steps'] = []
      for (const [index, step] of input.steps.entries()) {
        const ran = run(step)
        if (!ran.ok) return {ok: false, steps, error: {step: index, message: ran.refused}}
        steps.push({step: index, ref: ran.value})
      }
      return {ok: true, steps}
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    register: (surface, owner) => {
      const entry: Entry = {ref: `c${++count}`, surface, owner}
      entries.set(entry.ref, entry)
      return {
        report: (key, value, source) => {
          if (!entries.has(entry.ref)) return
          const change: AgentChange = {
            ref: entry.ref,
            kind: surface.kind,
            key,
            value: key === 'value' && surface.secret?.() === true ? REDACTED : value,
            source,
          }
          const label = labelFor(entry)
          if (label) change.label = label
          if (owner) change.owner = owner
          for (const listener of listeners) listener(change)
        },
        withdraw: () => entries.delete(entry.ref),
      }
    },
  }
}

const AgentRegistryContext = createContext<Registry>()
const AgentOwnerContext = createContext<Accessor<string>>()

export function AgentProvider(props: ParentProps) {
  return <AgentRegistryContext.Provider value={createAgentRegistry()}>{props.children}</AgentRegistryContext.Provider>
}

export function AgentScope(props: ParentProps<{owner: string}>) {
  const owner = createMemo(() => props.owner)
  return <AgentOwnerContext.Provider value={owner}>{props.children}</AgentOwnerContext.Provider>
}

export function useAgentRegistry(): AgentRegistry | undefined {
  return useContext(AgentRegistryContext)
}

export function useAgent(surface: AgentSurface): (key: string, value: unknown, source: string) => void {
  const registry = useContext(AgentRegistryContext)
  const owner = useContext(AgentOwnerContext)
  if (!registry) return () => undefined
  const registration = registry.register(surface, owner?.())
  onCleanup(registration.withdraw)
  return registration.report
}

export function useKitService<T extends MachineSchema>(
  machine: Machine<T>,
  props: Accessor<Partial<T['props']>>,
): Service<T> {
  const id = createUniqueId()
  const locale = useLocaleContext()
  const environment = useEnvironmentContext()
  const machineProps = createMemo(() => ({
    id,
    dir: locale().dir,
    getRootNode: environment().getRootNode,
    ...props(),
  }))
  return useMachine(machine, machineProps)
}

export function useFieldMachineProps(control: string) {
  const field = useFieldContext()
  return () => ({
    ids: {label: field?.().ids.label, [control]: field?.().ids.control},
    disabled: field?.().disabled,
    readOnly: field?.().readOnly,
    invalid: field?.().invalid,
    required: field?.().required,
  })
}

export function agentService<T extends MachineSchema>(service: Service<T>): Service<T> {
  return mergeProps(service, {
    send: (event: T['event']) => service.send({...event, source: 'agent'}),
  })
}

function changeSource<T extends MachineSchema>(service: Service<T>): string {
  const event = service.event.current()
  if (event.source === 'agent') return 'agent'
  return event.src ?? event.type
}

export function useMachineAgent<T extends MachineSchema>(
  service: () => Service<T>,
  surface: AgentSurface,
): (key: string, value: unknown) => void {
  const report = useAgent(surface)
  return (key, value) => report(key, value, changeSource(service()))
}

export function machineElement<T extends MachineSchema>(service: Service<T>, id: string | undefined) {
  return id === undefined ? null : service.scope.getById(id)
}

type ContextKey = 'dir' | 'getRootNode'

export function rootMachineKeys<Key extends string>(keys: Key[]): Exclude<Key, ContextKey>[] {
  return keys.filter((key): key is Exclude<Key, ContextKey> => key !== 'dir' && key !== 'getRootNode')
}
