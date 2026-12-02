import type {StandardSchemaV1} from '@standard-schema/spec'
import type {NavigateOptions, ViewSearch} from '@conciv/frontend-plugin-api'
import {isEqual} from 'es-toolkit'
import {widgetPluginErrors} from '@conciv/errors'

type Search = Readonly<Record<string, unknown>>

export type ViewSearchHost = {
  readonly current: () => Search | undefined
  readonly show: (next: (current: Search | undefined) => Search, options: NavigateOptions | undefined) => void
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
  }
}
