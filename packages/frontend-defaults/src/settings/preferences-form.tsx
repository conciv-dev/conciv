import {type JSX, Show} from 'solid-js'
import {SettingsLoad} from './settings-ui.js'
import {SettingNote} from './setting-note.js'
import {useMutation} from '@conciv/client/solid'
import {getRouteApi} from '@tanstack/solid-router'
import type {SettingsScope} from '@conciv/protocol'
import {useAnnounce} from '../shell/notice-context.js'
import {fieldContext, formContext} from './form-context.js'
import {usePreferences} from '../app/preferences-provider.js'
import {type AnyFieldApi, createFormHook} from '@tanstack/solid-form'
import {PreferenceKeySchema, type Preferences} from './preferences-schema.js'
import {SegmentField, SelectField, SkinField, SwitchField} from './setting-fields.js'

const {useAppForm} = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {SegmentField, SelectField, SkinField, SwitchField},
  formComponents: {},
})

const FORM = 'flex flex-col gap-3'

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
  const persist = (field: AnyFieldApi): void => {
    const key = PreferenceKeySchema.safeParse(field.name)
    if (!key.success) return
    save.mutateAsync({key: key.data, value: field.state.value}).then(
      () => {
        field.setErrorMap({onChange: undefined})
        field.setMeta((meta) => ({...meta, isTouched: false}))
      },
      () => {
        field.setErrorMap({onChange: 'Could not save this setting. Change it again to retry.'})
        announce('Could not save the setting', true)
      },
    )
  }
  return useAppForm(() => ({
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
    listeners: {onChange: ({fieldApi}) => persist(fieldApi)},
  }))
}
