import {type JSX, Show} from 'solid-js'
import {SettingsLoad} from './settings-ui.js'
import {SettingNote} from './setting-note.js'
import {useMutation} from '@conciv/client/solid'
import {getRouteApi} from '@tanstack/solid-router'
import type {SettingsScope} from '@conciv/protocol'
import {createFormHook} from '@tanstack/solid-form'
import {useAnnounce} from '../shell/notice-context.js'
import {fieldContext, formContext} from './form-context.js'
import {usePreferences} from '../app/preferences-provider.js'
import type {PreferenceKey, Preferences} from './preferences-schema.js'
import {SegmentField, SelectField, SkinField, SwitchField} from './setting-fields.js'

const {useAppForm} = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {SegmentField, SelectField, SkinField, SwitchField},
  formComponents: {},
})

const FORM = 'flex flex-col gap-3'

const SAVE_FAILED = 'Could not save this setting. Change it again to retry.'

const settingsRoute = getRouteApi('/panel/_authed/$sessionId/settings')

type PreferencesFormProps = {
  label: string
  children: (form: PreferencesFormApi) => JSX.Element
}

export function PreferencesForm(props: PreferencesFormProps): JSX.Element {
  const preferences = usePreferences()
  const search = settingsRoute.useSearch()
  return (
    <SettingsLoad status={preferences.status()} retry={preferences.retry}>
      <Show when={search().scope} keyed>
        {(scope) => {
          const form = createPreferencesForm(scope)
          return (
            <SettingNote.Provider value={(key, entry) => preferences.note(scope, key, entry)}>
              <form class={FORM} aria-label={props.label} onSubmit={(event) => event.preventDefault()}>
                {props.children(form)}
              </form>
            </SettingNote.Provider>
          )
        }}
      </Show>
    </SettingsLoad>
  )
}

type PreferencesFormApi = ReturnType<typeof createPreferencesForm>

function createPreferencesForm(scope: SettingsScope) {
  const preferences = usePreferences()
  const announce = useAnnounce()
  const save = useMutation(() => ({
    mutationFn: (change: {key: keyof Preferences; value: unknown}) =>
      preferences.write(scope, change.key, change.value),
  }))
  const form = useAppForm(() => ({
    defaultValues: {
      colorScheme: preferences.shown(scope, 'colorScheme'),
      skin: preferences.shown(scope, 'skin'),
      chatWidth: preferences.shown(scope, 'chatWidth'),
      launcher: preferences.shown(scope, 'launcher'),
      openOnLoad: preferences.shown(scope, 'openOnLoad'),
      closeOnOutsideClick: preferences.shown(scope, 'closeOnOutsideClick'),
      inspectable: preferences.shown(scope, 'inspectable'),
      commandShortcuts: preferences.shown(scope, 'commandShortcuts'),
      logLevel: preferences.shown(scope, 'logLevel'),
      logRedact: preferences.shown(scope, 'logRedact'),
    },
  }))
  const settled = (key: PreferenceKey, failure: string | undefined): void => {
    form.setFieldMeta(key, (meta) => ({
      ...meta,
      errorMap: {...meta.errorMap, onChange: failure},
      ...(failure === undefined ? {isTouched: false} : {}),
    }))
  }
  const persist = (key: PreferenceKey, value: unknown): void => {
    save.mutateAsync({key, value}).then(
      () => settled(key, undefined),
      () => {
        settled(key, SAVE_FAILED)
        announce('Could not save the setting', true)
      },
    )
  }
  return {form, persist}
}
