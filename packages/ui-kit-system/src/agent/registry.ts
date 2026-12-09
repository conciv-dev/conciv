import {agentErrors} from '@conciv/errors'
import {labelElements} from './accessible-name.js'
import {checkMarks, isOffLimits, isSecret, nameOf, textOf, unread, type MisnamedMark} from './marks.js'
import type {ChangeSource} from './modality.js'
import {
  createRegistryState,
  selectEntryByToken,
  selectRegistryEntry,
  stateKeys,
  transitionRegistry,
  type AgentDefinition,
  type AgentInstance,
  type Bound,
  type Details,
  type Entry,
  type Listener,
  type ObservedChange,
  type OffPageComponent,
  type RegistryEffect,
  type RegistryEvent,
} from './registry-machine.js'
import {composedClosest, inDocumentOrder} from './support.js'

const secret = /\b(password|current-password|new-password|one-time-code|cc-[a-z-]+)\b/i

const secretControl = (el: Element) => secret.test(`${el.getAttribute('type')} ${el.getAttribute('autocomplete')}`)

const fieldRoot = '[data-scope="field"][data-part="root"]'

const fieldOf = (el: Element) => composedClosest(el, fieldRoot)

const setterOf = (key: string) => `set${key.charAt(0).toUpperCase()}${key.slice(1)}`

const closedPopup = '[data-scope]:not([data-scope="tabs"], [data-scope="collapsible"])[data-part="content"][hidden]'

function bound(instance: AgentInstance) {
  return inDocumentOrder(instance.parts().filter((part) => part.el.isConnected))
}

function ownParts<Each extends Pick<Bound, 'key' | 'slot' | 'el'>>(parts: Each[]) {
  return parts.filter(
    (part) =>
      !part.key ||
      (!part.el.hasAttribute('data-value') &&
        parts.every((other) => other === part || (other.slot !== part.slot && other.key !== part.key))),
  )
}

function fieldInput(entry: Entry | undefined, parts: Bound[]) {
  const root = entry?.component === 'field' ? parts.find((part) => part.slot === 'root')?.el : undefined
  const control = root
    ? [
        ...root.querySelectorAll('[data-scope="field"][data-part="input"], [data-scope="field"][data-part="textarea"]'),
      ].find((el) => fieldOf(el) === root)
    : undefined
  return control?.matches('input, textarea') && !isOffLimits([control]) ? control : undefined
}

function shownParts(parts: Bound[]) {
  const shown = parts.filter((part) => !part.el.closest('[hidden]'))
  return shown.length ? shown : parts
}

function componentLabel(all: Bound[], entry?: Entry) {
  const shown = shownParts(all)
  return labelOf(shown, entry) ?? (shown === all ? undefined : labelOf(all, entry))
}

function labelOf(parts: Bound[], entry?: Entry) {
  const keyless = (slot: string) => parts.find((part) => part.slot === slot && !part.key)?.el
  const first = (slot: string) => {
    const found = parts.filter((part) => part.slot === slot)
    return new Set(found.map((part) => part.key)).size === 1 ? found[0]?.el : found.find((part) => !part.key)?.el
  }
  const ownLabel = () => {
    const el = first('label')
    const key = parts.find((part) => part.el === el)?.key
    return parts.some((part) => part.slot === 'item' && part.key === key) ? undefined : el
  }
  const text = (el: Element | undefined) => (el && textOf(el).slice(0, 80)) || undefined
  const label = text(ownLabel())
  if (label) {
    return label
  }
  const group = keyless('group') ?? keyless('root')
  const name = group && nameOf(group)
  if (name) {
    return name
  }
  const input =
    parts.find((part) => part.slot === 'input' || (part.slot === 'control' && part.el.matches('input, textarea')))
      ?.el ?? fieldInput(entry, parts)
  const popup = parts.find((part) => part.slot === 'content')?.el
  const header = parts.find((part) => part.slot === 'header')?.el
  const trigger = parts.some((part) => part.slot === 'trigger')
  const field = input && (!popup?.contains(input) || (!trigger && header?.contains(input))) && nameOf(input)
  if (field) {
    return field
  }
  const root = keyless('root')
  const button = root && (root.tagName === 'BUTTON' || root.getAttribute('role') === 'button') ? root : undefined
  const named = (el: Element | undefined) => (el && nameOf(el)) || text(el)
  const shown = named(first('title')) ?? named(first('heading')) ?? named(first('trigger')) ?? named(button)
  if (shown) {
    return shown
  }
  const keys = new Set(parts.map((part) => part.key).filter(Boolean))
  const keyed = keys.size === 1 ? parts.filter((part) => part.key) : []
  const sole = parts.filter(
    (part) =>
      part.key &&
      !part.slot.startsWith('group') &&
      !part.el.closest('[hidden]') &&
      parts.every(
        (other) =>
          other === part || (other.slot !== part.slot && (other.key !== part.key || other.el.contains(part.el))),
      ),
  )
  for (const part of [
    ...parts.filter((each) => !each.key),
    ...parts.filter((each) => trigger && each.key && each.el === popup),
    ...sole,
    ...keyed,
  ]) {
    if (popup !== part.el && popup?.contains(part.el)) {
      continue
    }
    const own = nameOf(part.el)
    if (own) {
      return own
    }
  }
  return undefined
}

const headerRow = (row: Element) =>
  !!row.closest('thead') ||
  (row.children.length > 0 &&
    [...row.children].every((cell) => cell.localName === 'th' || cell.getAttribute('role') === 'columnheader'))

const regions = '[role=tabpanel], [role=region], [role=group], fieldset, section'

function sectionsOf(parts: Bound[]) {
  const own = new Set<Element>(parts.map((part) => part.el))
  const names: string[] = []
  let region = (
    parts.find((part) => part.slot === 'trigger' || part.slot === 'root') ?? parts[0]
  )?.el.parentElement?.closest(regions)
  while (region) {
    const name = !own.has(region) && nameOf(region).slice(0, 80)
    if (name) {
      names.unshift(name)
    }
    region = region.parentElement?.closest(regions)
  }
  return names
}

function rowElementOf(parts: Bound[]) {
  const around = (part: Bound | undefined) => part?.el.closest('li, tr, [role=row], [role=listitem]') ?? undefined
  const triggers = parts.filter((part) => part.slot === 'trigger')
  let row = around(parts.find((part) => part.slot === 'trigger' || part.slot === 'root') ?? parts[0])
  if (new Set(triggers.map((part) => part.key)).size > 1) {
    const open = triggers.filter((part) => part.el.getAttribute('data-state') === 'open')
    const rows = new Set((open.length ? open : triggers).map(around))
    row = rows.size === 1 ? [...rows][0] : undefined
  }
  if (!row || headerRow(row) || parts.some((part) => part.el.contains(row))) {
    return undefined
  }
  return row
}

function rowOf(parts: Bound[]) {
  const row = rowElementOf(parts)
  if (!row) {
    return undefined
  }
  const own = parts.flatMap(({el}) => [el, ...labelElements(el)])
  const words: string[] = []
  const walker = row.ownerDocument.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    const text = node.textContent?.trim()
    if (parent && !own.some((el) => el.contains(node)) && !isOffLimits([parent]) && !parent.closest(unread) && text) {
      words.push(text)
    }
  }
  return words.join(' ').slice(0, 200) || undefined
}

type Step = {entry: Entry; secret: boolean}

type RegistryView = {
  entries: ReadonlyMap<string, Entry>
  offPage: ReadonlyMap<string, OffPageComponent>
  placeOf(component: {ref: string}): readonly string[] | undefined
  leftFrom(component: {ref: string}): number | undefined
  entryByToken(token: symbol): Entry | undefined
  canceled: ReadonlyMap<string, string>
  failed: ReadonlyMap<string, unknown>
  bound: typeof bound
  componentLabel: typeof componentLabel
  rowOf: typeof rowOf
  rowElementOf: typeof rowElementOf
  shownParts: typeof shownParts
  ownParts: typeof ownParts
  stateKeys: typeof stateKeys
  setterOf: typeof setterOf
  refresh(entry: Entry, parts: Bound[]): boolean
  retire(entry: Entry): void
  keepOffPage(entry: Entry, seen?: Record<string, unknown>): void
  commitStep(step?: Step): void
  see(input: {ref: string; shown?: boolean; seen?: Record<string, unknown>; listed?: number}): void
  forget(input: {ref: string}): void
  clearCanceled(): void
}

type Registry = {
  watch(input: {instance: AgentInstance; definition: AgentDefinition}): () => void
  report(input: {id: string; key: string; value: unknown; previous: unknown; details: Details}): void
  settle(input: {id: string; key: string; value: unknown; details: Details}): void
  cancel(input: {id: string; key: string; source: ChangeSource}): void
  fail(input: {id: string; error: unknown}): void
  listen(input: {listener: Listener; live?: boolean}): () => void
  elementsOf(ref: string): HTMLElement[]
  read(): RegistryView
  misnamed: MisnamedMark
}

function createRegistry({misnamed}: {misnamed: MisnamedMark}): Registry {
  const owner = {state: createRegistryState()}
  const marked = new WeakSet<Element>()

  function dispatch(event: RegistryEvent) {
    const {state, effects} = transitionRegistry(owner.state, event)
    owner.state = state
    effects.forEach(run)
  }

  function run(effect: RegistryEffect) {
    if (effect.type === 'keepOffPage') {
      keepOffPage(effect.entry)
      return
    }
    if (effect.type === 'notify') {
      send(effect)
      return
    }
    if (effect.type === 'clearStarted') {
      dispatch({type: 'startedCleared', token: effect.token, key: effect.key})
    }
  }

  function current(entry: Entry) {
    return selectEntryByToken(owner.state, entry.token) ?? entry
  }

  function watch({instance, definition}: {instance: AgentInstance; definition: AgentDefinition}) {
    const token = Symbol(instance.id)
    dispatch({type: 'added', instance, definition, token})
    return () => {
      dispatch({type: 'retired', token})
    }
  }

  function retire(entry: Entry) {
    dispatch({type: 'retired', token: entry.token})
  }

  function keepOffPage(entry: Entry, seen = entry.instance.deref()?.get()) {
    dispatch({type: 'keptOffPage', entry, seen})
  }

  function holdsSecret(field: Entry, parts: Bound[]) {
    const root = parts.find((part) => part.slot === 'root')?.el
    const own = (el: Element) => fieldOf(el) === root
    if (!root) {
      return false
    }
    if (
      Array.from(root.querySelectorAll('input, textarea, select')).some(
        (el) => own(el) && (secretControl(el) || isSecret([el])),
      )
    ) {
      return true
    }
    for (const other of owner.state.entries.values()) {
      const instance = other.token !== field.token && other.secret ? other.instance.deref() : undefined
      for (const {el} of instance?.parts() ?? []) {
        if (root.contains(el) && own(el)) {
          return true
        }
      }
    }
    return false
  }

  function guard(entry: Entry, parts: Bound[]) {
    const elements = parts.map((part) => part.el)
    return {
      secret:
        !!entry.secret ||
        isSecret(elements) ||
        parts.some(({el}) => secretControl(el)) ||
        (entry.component === 'field' && holdsSecret(entry, parts)),
      offLimits: isOffLimits(elements) || elements.every((el) => el.matches('input[type="hidden"]')),
    }
  }

  function refresh(entry: Entry, parts: Bound[]) {
    const closed = !!entry.shown && parts.length > 0 && parts.every((part) => part.el.closest(closedPopup))
    if (closed) {
      dispatch({type: 'guarded', ref: entry.ref, ...guard(entry, parts)})
    } else if (parts.length) {
      remember(entry, parts)
    }
    return closed
  }

  function keepSeen(entry: Entry) {
    const instance = entry.instance.deref()
    const parts = instance ? bound(instance) : []
    if (instance && !parts.every((part) => part.el.closest(closedPopup))) {
      dispatch({type: 'seen', ref: entry.ref, seen: instance.get()})
    }
  }

  function remember(entry: Entry, parts: Bound[]) {
    const elements = parts.map((part) => part.el)
    checkMarks({elements, marked, misnamed})
    const hidden = parts.every((part) => part.el.closest('[hidden]'))
    dispatch({
      type: 'remembered',
      ref: entry.ref,
      label: componentLabel(parts, entry) ?? (hidden ? entry.label : undefined),
      row: rowOf(parts),
      ...guard(entry, parts),
      sections: sectionsOf(parts),
      hidden,
    })
  }

  function report({
    id,
    key,
    value,
    previous,
    details,
  }: {
    id: string
    key: string
    value: unknown
    previous: unknown
    details: Details
  }) {
    const entry = selectRegistryEntry(owner.state, id)
    if (!entry) {
      return
    }
    if (entry.shown) {
      keepSeen(entry)
    }
    dispatch({type: 'changed', id, key, value, previous, details})
  }

  function settle({id, key, value, details}: {id: string; key: string; value: unknown; details: Details}) {
    dispatch({type: 'committed', id, key, value, details})
  }

  function cancel({id, key, source}: {id: string; key: string; source: ChangeSource}) {
    dispatch({type: 'canceled', id, key, source})
  }

  function fail({id, error}: {id: string; error: unknown}) {
    dispatch({type: 'failed', id, error})
  }

  function commitStep(step?: Step) {
    const entry = step && current(step.entry)
    const instance = step?.entry.instance.deref()
    const {effects, state} = transitionRegistry(owner.state, {
      type: 'stepCommitted',
      entry: step?.entry,
      state: instance?.get(),
    })
    owner.state = state
    let failed: {error: unknown} | undefined
    for (const effect of effects) {
      if (effect.type !== 'commit' || !entry) {
        continue
      }
      try {
        instance?.commit?.({key: effect.key, value: effect.value, details: effect.details})
        settle(effect)
      } catch (error) {
        failed ??= {
          error:
            step.secret || entry.secret
              ? agentErrors.COMMIT_FAILED({name: `${entry.label ?? entry.component} (${entry.ref})`})
              : error,
        }
      }
    }
    if (failed) {
      throw failed.error
    }
  }

  function send({
    ref,
    key,
    value,
    details,
    previous,
    live,
  }: {
    ref: string
    key: string
    value: unknown
    details: Details
    previous: unknown
    live: boolean | undefined
  }) {
    const sent = owner.state.entries.get(ref)
    const instance = sent?.instance.deref()
    if (!sent || !instance) {
      return
    }
    const parts = bound(instance)
    refresh(sent, parts)
    const entry = current(sent)
    const change: ObservedChange = {
      ref: entry.ref,
      component: entry.component,
      id: entry.id,
      key,
      value: entry.secret ? '[redacted]' : value,
      previous: entry.secret ? '[redacted]' : previous,
      reason: details.reason,
      source: details.source,
    }
    if (entry.label) {
      change.label = entry.label
    }
    if (entry.row) {
      change.row = entry.row
    }
    if (details.callId !== undefined) {
      change.callId = details.callId
    }
    const heard = new Set<Listener>()
    const next = () => [...owner.state.listeners].find(([listener]) => !heard.has(listener))
    for (let each = next(); each; each = next()) {
      const [listener, hearsSteps] = each
      heard.add(listener)
      if ((live ?? hearsSteps) === hearsSteps) {
        listener(change, parts)
      }
    }
  }

  function listen({listener, live = false}: {listener: Listener; live?: boolean}) {
    dispatch({type: 'listened', listener, live})
    return () => {
      dispatch({type: 'unlistened', listener})
    }
  }

  function elementsOf(ref: string) {
    const instance = owner.state.entries.get(ref)?.instance.deref()
    return instance ? bound(instance).map((part) => part.el) : []
  }

  const view: RegistryView = {
    get entries() {
      return owner.state.entries
    },
    get offPage() {
      return owner.state.offPage
    },
    get canceled() {
      return owner.state.canceled
    },
    get failed() {
      return owner.state.failed
    },
    placeOf: ({ref}) => owner.state.placeOf.get(ref),
    leftFrom: ({ref}) => owner.state.leftFrom.get(ref),
    entryByToken: (token) => selectEntryByToken(owner.state, token),
    bound,
    componentLabel,
    rowOf,
    rowElementOf,
    shownParts,
    ownParts,
    stateKeys,
    setterOf,
    refresh,
    retire,
    keepOffPage,
    commitStep,
    see: ({ref, ...fields}) => dispatch({type: 'seen', ref, ...fields}),
    forget: ({ref}) => dispatch({type: 'forgotten', ref}),
    clearCanceled: () => dispatch({type: 'canceledCleared'}),
  }

  function read(): RegistryView {
    return view
  }

  return {watch, report, settle, cancel, fail, listen, elementsOf, read, misnamed}
}

export {
  createRegistry,
  type AgentDefinition,
  type AgentInstance,
  type Bound,
  type Entry,
  type ObservedChange,
  type Registry,
  type RegistryView,
}
