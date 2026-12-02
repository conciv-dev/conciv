import type {StandardSchemaV1} from '@standard-schema/spec'
import type {ViewSearch, ViewSearchOptions} from '@conciv/frontend-plugin-api'
import {isEqual} from 'es-toolkit'
import {widgetPluginErrors} from '@conciv/errors'

type Search = Readonly<Record<string, unknown>>

export type ViewSearchHost = {
  readonly reserved: readonly string[]
  readonly current: () => Search | undefined
  readonly show: (next: (current: Search | undefined) => Search, options: ViewSearchOptions | undefined) => void
  readonly marked: (mark: string) => boolean
}

export function createViewSearch<S extends StandardSchemaV1<unknown, object>>(
  view: string,
  schema: S,
  host: ViewSearchHost,
): ViewSearch<StandardSchemaV1.InferOutput<S>> {
  const validate = (raw: unknown) => {
    const result = schema['~standard'].validate(raw)

    if (result instanceof Promise) throw widgetPluginErrors.SEARCH_SCHEMA_REFUSED({view})

    return result
  }
  const empty = validate({})

  if (empty.issues) throw widgetPluginErrors.SEARCH_SCHEMA_REFUSED({view})
  const defaults = empty.value
  const probe = validate(Object.fromEntries(host.reserved.map((key) => [key, ''])))
  const named = new Set([
    ...Object.keys(defaults),
    ...(probe.issues ? probe.issues.map((issue) => issueKey(issue.path?.[0])) : Object.keys(probe.value)),
  ])
  const keys = host.reserved.filter((key) => named.has(key))

  if (keys.length > 0) throw widgetPluginErrors.SEARCH_KEY_RESERVED({view, keys})
  const defaultFields = new Map(Object.entries(defaults))
  const read = (raw: Search | undefined) => {
    if (raw === undefined) return defaults
    const result = validate(raw)

    return result.issues ? defaults : result.value
  }

  return {
    value: () => read(host.current()),
    set: (next, options) =>
      host.show(
        (raw) =>
          Object.fromEntries(
            Object.entries({...read(raw), ...next}).filter(
              ([key, value]) => value !== undefined && !isEqual(value, defaultFields.get(key)),
            ),
          ),
        options,
      ),
    marked: (mark) => host.marked(mark),
  }
}

function issueKey(segment: PropertyKey | StandardSchemaV1.PathSegment | undefined) {
  if (segment === undefined) return undefined
  if (typeof segment === 'object') return String(segment.key)

  return String(segment)
}
