import {For, type JSX} from 'solid-js'
import {createLazyFileRoute} from '@tanstack/solid-router'
import {PreferencesForm} from '../settings/preferences-form.js'
import {Group} from '@internal/frontend-app-api/plugin/settings-layout'
import {SHORTCUT_SECTIONS, ShortcutsList} from '../settings/shortcuts-list.js'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings/shortcuts')({component: ShortcutsSettings})

function ShortcutsSettings(): JSX.Element {
  const search = Route.useSearch()
  return (
    <PreferencesForm label="Shortcuts">
      {({form, persist}) => (
        <form.AppField
          name="commandShortcuts"
          listeners={{onChange: ({fieldApi, value}) => persist(fieldApi.name, value)}}
        >
          {(field) => (
            <For each={SHORTCUT_SECTIONS}>
              {(section, index) => (
                <Group
                  title={section.title}
                  description={index() === 0 ? 'Click a command to record new keys' : undefined}
                >
                  <ShortcutsList section={section} field={field()} scope={search().scope} />
                </Group>
              )}
            </For>
          )}
        </form.AppField>
      )}
    </PreferencesForm>
  )
}
