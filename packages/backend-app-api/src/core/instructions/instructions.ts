import {createHash} from 'crypto'
import * as Instruction from '@conciv/protocol/schema/instruction'
import {Data, Effect, Option, Schema} from 'effect'
import {canonicalJson} from '../util/canonical-json.js'
import {instructionsErrors} from '@conciv/errors'
import type {EvlogError} from 'evlog'

export const Key = Instruction.Key
export type Key = Instruction.Key
export const Hash = Instruction.Hash
export type Hash = Instruction.Hash
export const Values = Instruction.Values
export type Values = Instruction.Values
export const Delta = Instruction.Delta
export type Delta = Instruction.Delta

type NonValue = Data.TaggedEnum<{Unavailable: {}; Removed: {}}>
const NonValue = Data.taggedEnum<NonValue>()

export const unavailable = NonValue.Unavailable()
export type Unavailable = typeof unavailable

export const removed = NonValue.Removed()
export type Removed = typeof removed

export interface Source {
  readonly key: Key
  readonly read: Effect.Effect<Schema.Json | Unavailable | Removed, EvlogError>
  readonly initial: (value: Schema.Json) => string | undefined
  readonly changed: (previous: Schema.Json, current: Schema.Json) => string | undefined
  readonly removed: (previous: Schema.Json) => string | undefined
}

export declare namespace Source {
  export interface Definition<A> {
    readonly key: Key
    readonly codec: Schema.Codec<A, Schema.Json>
    readonly read: Effect.Effect<A | Unavailable | Removed>
    readonly render: {
      readonly initial: (current: A) => string
      readonly changed: (previous: A, current: A) => string | undefined
      readonly removed?: (previous: A) => string
    }
  }
}

export type List = ReadonlyArray<Source>

export type ReadResult = ReadonlyArray<{
  readonly key: Key
  readonly value: Schema.Json | Unavailable | Removed
}>

export interface Admission {
  readonly delta: Delta
  readonly blobs: Readonly<Record<string, Schema.Json>>
}

export const empty: List = []

export function make<A>(source: Source.Definition<A>): List {
  const decode = Schema.decodeUnknownOption(source.codec)
  const encode = Schema.encodeEffect(source.codec)
  const initial = (value: A) => requireText(source.key, 'initial', source.render.initial(value))
  const decodeValue = (value: Schema.Json) =>
    Option.getOrThrowWith(decode(value), () => instructionsErrors.INVALID_VALUE({key: source.key}))
  return [
    {
      key: source.key,
      read: source.read.pipe(
        Effect.flatMap((value): Effect.Effect<Schema.Json | Unavailable | Removed, EvlogError> => {
          if (isUnavailable(value)) return Effect.succeed(unavailable)
          if (isRemoved(value)) return Effect.succeed(removed)
          const invalid = () => instructionsErrors.INVALID_VALUE({key: source.key})
          return encode(value).pipe(
            Effect.mapError(invalid),
            Effect.filterOrFail((encoded) => Option.isSome(decode(encoded)), invalid),
          )
        }),
      ),
      initial: (value) => initial(decodeValue(value)),
      changed: (previous, current) => {
        const before = decode(previous)
        const after = decodeValue(current)
        if (Option.isNone(before)) return initial(after)
        const text = source.render.changed(before.value, after)
        return text === undefined ? undefined : requireText(source.key, 'changed', text)
      },
      removed: (previous) => {
        const decoded = decodeValue(previous)
        return source.render.removed === undefined
          ? undefined
          : requireText(source.key, 'removed', source.render.removed(decoded))
      },
    },
  ]
}

export function combine(values: ReadonlyArray<List>): List {
  const sources = values.flat()
  const keys = new Set<Key>()
  for (const source of sources) {
    if (keys.has(source.key)) throw instructionsErrors.DUPLICATE_KEY({key: source.key})
    keys.add(source.key)
  }
  return sources
}

export function read(value: List): Effect.Effect<ReadResult, EvlogError> {
  return Effect.forEach(
    value,
    (source) => source.read.pipe(Effect.map((observed) => ({key: source.key, value: observed}))),
    {concurrency: 'unbounded'},
  )
}

export function diff(observed: ReadResult, previous?: Values): Effect.Effect<Admission, EvlogError> {
  const blocked = previous ? [] : observed.flatMap((entry) => (isUnavailable(entry.value) ? [entry.key] : []))
  if (blocked.length > 0)
    return Effect.fail(instructionsErrors.INITIALIZATION_BLOCKED({keys: blocked.join(', '), internal: {keys: blocked}}))
  const delta: Record<string, Hash | Instruction.Removed> = {}
  const blobs: Record<string, Schema.Json> = {}
  for (const entry of observed) {
    if (isUnavailable(entry.value)) continue
    if (isRemoved(entry.value)) {
      if (previous && Object.hasOwn(previous, entry.key)) delta[entry.key] = Instruction.removed
      continue
    }
    const next = hash(entry.value)
    if (previous?.[entry.key] === next) continue
    delta[entry.key] = next
    blobs[next] = entry.value
  }
  return Effect.succeed({delta, blobs})
}

export interface Rendered {
  readonly key: Key
  readonly text: string
}

export function renderInitial(value: List, values: Readonly<Record<string, Schema.Json>>): ReadonlyArray<Rendered> {
  return value.flatMap((source) => {
    if (!Object.hasOwn(values, source.key)) return []
    const stored = values[source.key]
    if (stored === undefined) return []
    const text = source.initial(stored)
    return text === undefined ? [] : [{key: source.key, text}]
  })
}

export function join(rendered: ReadonlyArray<Rendered>) {
  return render(rendered.map((part) => part.text))
}

export function renderUpdate(
  value: List,
  previous: Readonly<Record<string, Schema.Json>>,
  delta: Readonly<Record<string, Option.Option<Schema.Json>>>,
) {
  return render(
    value.flatMap((source) => {
      if (!Object.hasOwn(delta, source.key)) return []
      const current = delta[source.key]
      if (current === undefined) return []
      if (Option.isNone(current)) {
        if (!Object.hasOwn(previous, source.key)) return []
        const last = previous[source.key]
        if (last === undefined) return []
        const text = source.removed(last)
        return text === undefined ? [] : [text]
      }
      const next = current.value
      const before = previous[source.key]
      const text =
        Object.hasOwn(previous, source.key) && before !== undefined
          ? source.changed(before, next)
          : source.initial(next)
      return text === undefined ? [] : [text]
    }),
  )
}

export function hash(value: Schema.Json) {
  return Hash.make(createHash('sha256').update(canonicalJson(value)).digest('hex'))
}

export function applyHashDelta(values: Values, delta: Delta): Values {
  const result: Record<string, Hash> = {...values}
  for (const [key, value] of Object.entries(delta)) {
    if (value === Instruction.removed) delete result[key]
    else result[key] = value
  }
  return result
}

export function diffByKey<A>(
  previous: ReadonlyArray<A>,
  current: ReadonlyArray<A>,
  key: (value: A) => string,
  changed: (previous: A, current: A) => boolean,
): {
  readonly added: ReadonlyArray<A>
  readonly removed: ReadonlyArray<A>
  readonly changed: ReadonlyArray<{readonly previous: A; readonly current: A}>
} {
  const currentKeys = new Set(current.map(key))
  const previousByKey = new Map(previous.map((value) => [key(value), value] as const))
  return {
    added: current.filter((value) => !previousByKey.has(key(value))),
    removed: previous.filter((value) => !currentKeys.has(key(value))),
    changed: current.flatMap((value) => {
      const before = previousByKey.get(key(value))
      return before === undefined || !changed(before, value) ? [] : [{previous: before, current: value}]
    }),
  }
}

export function listUpdate<A>(input: {
  readonly key: (value: A) => string
  readonly changed: (previous: A, current: A) => boolean
  readonly entries: (values: ReadonlyArray<A>) => ReadonlyArray<string>
  readonly render: (values: ReadonlyArray<A>) => string
  readonly text: {
    readonly replaced: string
    readonly added: string
    readonly changed: string
    readonly removed: (keys: string) => string
  }
}) {
  return (previous: ReadonlyArray<A>, current: ReadonlyArray<A>) => {
    const changes = diffByKey(previous, current, input.key, input.changed)
    if (changes.added.length === 0 && changes.changed.length === 0 && changes.removed.length === 0)
      return [input.text.replaced, input.render(current)].join('\n')
    return [
      ...(changes.added.length === 0 ? [] : [input.text.added, ...input.entries(changes.added)]),
      ...(changes.changed.length === 0
        ? []
        : [input.text.changed, ...input.entries(changes.changed.map((change) => change.current))]),
      ...(changes.removed.length === 0 ? [] : [input.text.removed(changes.removed.map(input.key).join(', '))]),
    ].join('\n')
  }
}

function render(parts: ReadonlyArray<string>) {
  return parts.join('\n\n')
}

function isUnavailable(value: unknown): value is Unavailable {
  return value === unavailable
}

function isRemoved(value: unknown): value is Removed {
  return value === removed
}

function requireText(key: Key, kind: string, text: string) {
  if (text.length === 0) throw instructionsErrors.EMPTY_RENDER({key, kind})
  return text
}
