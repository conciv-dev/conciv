import {createMemo, createSignal, untrack, type Accessor} from 'solid-js'
import {isEqual, noop} from 'es-toolkit'
import type {SettingsScope} from '@conciv/protocol'
import type {Preferences, PreferencesApi} from '../../settings/preferences-schema.js'

const PLACE_SCOPE: SettingsScope = 'project'

type PlaceKey = 'launcherSpot' | 'panelSize' | 'sheetHeight' | 'dock' | 'dockWidth' | 'magnetic'

export type Kept<T> = {
  value: Accessor<T>
  stored: Accessor<T>
  set: (value: T) => void
  save: () => void
}

type Draft<T> = {value: T; from: T}

export function createKept<K extends PlaceKey>(options: {preferences: PreferencesApi; key: K}): Kept<Preferences[K]> {
  const {preferences, key} = options
  const stored = createMemo(() => preferences.stored()[key], undefined, {equals: isEqual})
  const [draft, setDraft] = createSignal<Draft<Preferences[K]> | null>(null)
  const live = (): Draft<Preferences[K]> | null => {
    const held = draft()
    return held && isEqual(held.from, stored()) ? held : null
  }
  const value = createMemo(() => live()?.value ?? stored())
  return {
    value,
    stored,
    set: (next) => setDraft({value: next, from: untrack(live)?.from ?? untrack(stored)}),
    save: () => {
      preferences.write(PLACE_SCOPE, key, untrack(value)).catch(noop)
    },
  }
}
