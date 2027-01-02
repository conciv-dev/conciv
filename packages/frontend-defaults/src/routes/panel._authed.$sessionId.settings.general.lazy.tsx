import {type JSX, Show} from 'solid-js'
import {SKIN_NAMES} from '@conciv/ui-kit-system'
import {usePlacement} from '../shell/placement.js'
import {SelectRow} from '../settings/setting-fields.js'
import type {LogLevel} from '@conciv/types/config-types'
import {createLazyFileRoute} from '@tanstack/solid-router'
import {PreferencesForm} from '../settings/preferences-form.js'
import {Group} from '@internal/frontend-app-api/plugin/settings-layout'
import {useHostTheme, usePreferences} from '../app/preferences-provider.js'
import {PluginSettingsSections} from '../runtime/plugin/settings-page-view.js'
import {chooseDock, POSITIONS, readPosition} from '../shell/panel/position-menu.js'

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

const PANEL_POSITIONS = POSITIONS.map((position) => ({value: position.value, label: position.label}))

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

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings/general')({component: GeneralSettings})

function GeneralSettings(): JSX.Element {
  const theme = useHostTheme()
  const preferences = usePreferences()
  const place = usePlacement()
  const launchers = () =>
    preferences.launcher() === 'native' ? [{value: 'native', label: 'Native'}, ...WEB_LAUNCHERS] : WEB_LAUNCHERS
  return (
    <PreferencesForm label="General">
      {({form, persist}) => (
        <>
          <Group title="Appearance" description="How the panel looks in this browser">
            <form.AppField
              name="colorScheme"
              listeners={{onChange: ({fieldApi, value}) => persist(fieldApi.name, value)}}
            >
              {(field) => (
                <field.SegmentField
                  label="Color mode"
                  hint="Auto follows the page, then your system."
                  options={COLOR_MODES}
                />
              )}
            </form.AppField>
            <form.AppField name="skin" listeners={{onChange: ({fieldApi, value}) => persist(fieldApi.name, value)}}>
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
            <form.AppField
              name="chatWidth"
              listeners={{onChange: ({fieldApi, value}) => persist(fieldApi.name, value)}}
            >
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
            <form.AppField
              name="launcher"
              listeners={{onChange: ({fieldApi, value}) => persist(fieldApi.name, value)}}
              defaultValue={preferences.launcher()}
            >
              {(field) => (
                <field.SelectField
                  label="Launcher"
                  hint="The button that opens conciv on the page."
                  options={launchers()}
                  lock={preferences.lock('launcher')}
                />
              )}
            </form.AppField>
            <form.AppField
              name="openOnLoad"
              listeners={{onChange: ({fieldApi, value}) => persist(fieldApi.name, value)}}
              defaultValue={preferences.openOnLoad()}
            >
              {(field) => <field.SwitchField label="Open on page load" lock={preferences.lock('openOnLoad')} />}
            </form.AppField>
            <form.AppField
              name="closeOnOutsideClick"
              listeners={{onChange: ({fieldApi, value}) => persist(fieldApi.name, value)}}
            >
              {(field) => (
                <field.SwitchField label="Close on outside click" hint="Clicking the page closes the panel." />
              )}
            </form.AppField>
            <Show when={place.positionable()}>
              <SelectRow
                label="Position"
                options={PANEL_POSITIONS}
                value={readPosition(place)}
                onValueChange={(value) => chooseDock({place, value})}
              />
            </Show>
          </Group>
          <Group title="Logs" description="What conciv records while it runs">
            <form.AppField name="logLevel" listeners={{onChange: ({fieldApi, value}) => persist(fieldApi.name, value)}}>
              {(field) => (
                <field.SelectField
                  label="Log level"
                  hint="What the engine and the widget record. Read it with conciv logs."
                  options={LOG_LEVELS}
                  lock={preferences.lock('logLevel')}
                />
              )}
            </form.AppField>
            <form.AppField
              name="logRedact"
              listeners={{onChange: ({fieldApi, value}) => persist(fieldApi.name, value)}}
            >
              {(field) => (
                <field.SwitchField
                  label="Redact logs"
                  hint="Masks emails, tokens, card numbers and keys in the logs conciv writes."
                  lock={preferences.lock('logRedact')}
                />
              )}
            </form.AppField>
          </Group>
          <PluginSettingsSections page="general" section="general" />
          <PluginSettingsSections page="general" />
        </>
      )}
    </PreferencesForm>
  )
}
