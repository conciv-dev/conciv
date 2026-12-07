import {createLazyFileRoute} from '@tanstack/solid-router'
import type {JSX} from 'solid-js'
import {useMutation, useQuery} from '@conciv/client'
import {SKIN_NAMES} from '@conciv/ui-kit-system'
import type {LogLevel} from '@conciv/types/config-types'
import {useAppData, useHostTheme, usePreferences} from '../app/context.js'
import {PreferencesForm, SAVE_FAILED} from '../settings/preferences-form.js'
import {SelectInput, SwitchInput} from '../settings/setting-fields.js'
import {SettingRowView} from '../settings/settings-ui.js'
import {Group} from '@internal/frontend-app-api/plugin/settings-layout'
import {PluginSettingsSections} from '../runtime/plugin/settings-page-view.js'

const COLOR_MODES = [
  {value: 'page', label: 'Auto'},
  {value: 'light', label: 'Light'},
  {value: 'dark', label: 'Dark'},
]

const CHAT_WIDTHS = [
  {value: 'full', label: 'Full'},
  {value: 'wide', label: 'Wide'},
  {value: 'centered', label: 'Centered'},
  {value: 'focused', label: 'Focused'},
]

const LOG_LEVELS: readonly {value: LogLevel; label: string}[] = [
  {value: 'off', label: 'Off'},
  {value: 'error', label: 'Error'},
  {value: 'warn', label: 'Warn'},
  {value: 'info', label: 'Info'},
  {value: 'debug', label: 'Debug'},
  {value: 'trace', label: 'Trace'},
]

const WEB_LAUNCHERS = [
  {value: 'mascot', label: 'Mascot'},
  {value: 'hidden', label: 'Hidden'},
]

function sharedLevel(levels: {engine: LogLevel; widget: LogLevel} | undefined): LogLevel | undefined {
  return levels === undefined || levels.engine !== levels.widget ? undefined : levels.engine
}

function saveError(change: {isError: boolean}): string | undefined {
  return change.isError ? SAVE_FAILED : undefined
}

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings/general')({component: GeneralSettings})

function LogsGroup(): JSX.Element {
  const appData = useAppData()
  const levels = useQuery(() => appData.utils.logs.level.liveOptions())
  const setLevel = useMutation(() => appData.utils.logs.setLevel.mutationOptions())
  const setRedact = useMutation(() => appData.utils.logs.setRedact.mutationOptions())
  return (
    <Group title="Logs" description="What conciv records while it runs">
      <SettingRowView
        label="Log level"
        hint="What the engine and the widget record. Read it with conciv logs."
        error={saveError(setLevel)}
      >
        <SelectInput
          name="logLevel"
          options={LOG_LEVELS}
          value={sharedLevel(levels.data)}
          readOnly={!levels.isSuccess}
          onChange={(level) => setLevel.mutate({level, scope: 'all'})}
        />
      </SettingRowView>
      <SettingRowView
        label="Redact logs"
        hint="Masks emails, tokens, card numbers and keys in the logs conciv writes."
        error={saveError(setRedact)}
      >
        <SwitchInput
          label="Redact logs"
          name="logRedact"
          checked={levels.data?.redact ?? false}
          readOnly={!levels.isSuccess}
          onChange={(redact) => setRedact.mutate({redact})}
        />
      </SettingRowView>
    </Group>
  )
}

function GeneralSettings(): JSX.Element {
  const theme = useHostTheme()
  const preferences = usePreferences()
  const launchers = () =>
    preferences.launcher() === 'native' ? [{value: 'native', label: 'Native'}, ...WEB_LAUNCHERS] : WEB_LAUNCHERS
  return (
    <PreferencesForm label="General">
      {(form) => (
        <>
          <Group title="Appearance" description="How the panel looks in this browser">
            <form.AppField name="colorScheme">
              {(field) => (
                <field.SegmentField
                  label="Color mode"
                  hint="Auto follows the page, then your system."
                  options={COLOR_MODES}
                />
              )}
            </form.AppField>
            <form.AppField name="skin">
              {(field) => (
                <field.SkinField
                  label="Skin"
                  hint="Shapes, type and accent of the panel."
                  skins={SKIN_NAMES}
                  shown={theme().skinFromPage ? theme().skin : undefined}
                  lock={theme().skinFromPage ? 'Set by the page in --conciv-skin' : undefined}
                />
              )}
            </form.AppField>
            <form.AppField name="chatWidth">
              {(field) => (
                <field.SegmentField
                  label="Chat width"
                  hint="How wide the conversation runs on a wide panel."
                  options={CHAT_WIDTHS}
                />
              )}
            </form.AppField>
          </Group>
          <Group title="Panel" description="How conciv opens on the page">
            <form.AppField name="launcher" defaultValue={preferences.launcher()}>
              {(field) => (
                <field.SelectField
                  label="Launcher"
                  hint="The button that opens conciv on the page."
                  options={launchers()}
                  lock={preferences.lock('launcher')}
                />
              )}
            </form.AppField>
            <form.AppField name="openOnLoad" defaultValue={preferences.openOnLoad()}>
              {(field) => <field.SwitchField label="Open on page load" lock={preferences.lock('openOnLoad')} />}
            </form.AppField>
            <form.AppField name="closeOnOutsideClick">
              {(field) => (
                <field.SwitchField label="Close on outside click" hint="Clicking the page closes the panel." />
              )}
            </form.AppField>
          </Group>
          <LogsGroup />
          <PluginSettingsSections page="general" section="general" />
          <PluginSettingsSections page="general" />
        </>
      )}
    </PreferencesForm>
  )
}
