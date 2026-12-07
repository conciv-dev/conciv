import {createLazyFileRoute} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {SKIN_NAMES} from '@conciv/ui-kit-system'
import {useHostTheme, usePreferences} from '../app/context.js'
import {usePanelChrome} from '../app/panel-chrome.js'
import {POSITIONS, chooseDock} from '../shell/panel/position-menu.js'
import {SelectRow} from '../settings/setting-fields.js'
import {PreferencesForm} from '../settings/preferences-form.js'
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

const PANEL_POSITIONS = POSITIONS.map((position) => ({value: position.value, label: position.label}))

const WEB_LAUNCHERS = [
  {value: 'mascot', label: 'Mascot'},
  {value: 'hidden', label: 'Hidden'},
]

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings/general')({component: GeneralSettings})

function GeneralSettings(): JSX.Element {
  const theme = useHostTheme()
  const preferences = usePreferences()
  const place = usePanelChrome().place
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
            <Show when={place.dock.launcher.allowed()}>
              <SelectRow
                label="Position"
                options={PANEL_POSITIONS}
                value={place.dock.side() ?? 'float'}
                onValueChange={(value) => chooseDock({dock: place.dock, value})}
              />
            </Show>
          </Group>
          <PluginSettingsSections page="general" section="general" />
          <PluginSettingsSections page="general" />
        </>
      )}
    </PreferencesForm>
  )
}
