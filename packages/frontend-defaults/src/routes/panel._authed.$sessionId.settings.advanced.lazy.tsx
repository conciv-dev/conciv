import {Outlet, createLazyFileRoute} from '@tanstack/solid-router'
import {Link} from '../lib/link.js'
import {createMemo, For, type JSX} from 'solid-js'
import {useMutation} from '@conciv/client'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import RotateCcw from 'lucide-solid/icons/rotate-ccw'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {useAnnounce, usePreferences} from '../app/context.js'
import {usePanelChrome} from '../app/panel-chrome.js'
import {morph} from '../lib/morph.js'
import type {PreferenceKey} from '../settings/preferences-schema.js'
import {ActionRow, Group} from '@internal/frontend-app-api/plugin/settings-layout'
import {BUTTON_DANGER_FILL, BUTTON_WARN} from '../settings/settings-ui.js'
import {SCOPE_NAMES} from '../settings/scope-names.js'
import {PreferencesForm} from '../settings/preferences-form.js'
import {Route as AdvancedRoute} from './panel._authed.$sessionId.settings.advanced'

const RESETS: {label: string; hint: string; action: string; keys: PreferenceKey[]}[] = [
  {label: 'Shortcuts', hint: 'Back to the default keys.', action: 'Reset shortcuts', keys: ['commandShortcuts']},
]

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings/advanced')({component: AdvancedSettings})

function AdvancedSettings(): JSX.Element {
  const preferences = usePreferences()
  const announce = useAnnounce()
  const search = Route.useSearch()
  const place = usePanelChrome().place
  const placeReset = useMachine({
    machine: button,
    props: {
      type: 'button',
      action: () => {
        morph({parts: place.dock.parts(), change: () => place.reset()})
        announce('Position and size reset')
      },
    },
  })
  const placeResetApi = createMemo(() => button.connect(placeReset, placeReset.normalize))
  const reset = useMutation(() => ({
    mutationFn: (keys: PreferenceKey[]) => preferences.reset(search().scope, keys),
    onSuccess: () => announce('Settings reset'),
    onError: () => announce('Could not reset the settings', true),
  }))
  return (
    <div class="flex flex-col gap-3.5">
      <PreferencesForm label="Agent">
        {(form) => (
          <Group title="Agent" description="What the agent may look at">
            <form.AppField name="inspectable">
              {(field) => (
                <field.SwitchField
                  label="Let the agent inspect conciv"
                  hint="The agent can read conciv's own panel and requests, never act on them."
                />
              )}
            </form.AppField>
          </Group>
        )}
      </PreferencesForm>
      <Group title="Reset" description="Put one part back to its defaults">
        <For each={RESETS}>
          {(entry) => {
            const service = useMachine({
              machine: button,
              props: {
                type: 'button',
                get disabled() {
                  return reset.isPending
                },
                action: () => reset.mutate(entry.keys),
              },
            })
            const api = createMemo(() => button.connect(service, service.normalize))
            return (
              <ActionRow label={entry.label} hint={entry.hint}>
                <button {...api().getRootProps()} class={BUTTON_WARN}>
                  <RotateCcw class="icon-line" aria-hidden="true" />
                  <span class="block text-cap-box">{entry.action}</span>
                </button>
              </ActionRow>
            )
          }}
        </For>
        <ActionRow
          label="Position and size"
          hint="The launcher's spot, the panel's size and dock, back to the defaults."
        >
          <button {...placeResetApi().getRootProps()} class={BUTTON_WARN}>
            <RotateCcw class="icon-line" aria-hidden="true" />
            <span class="block text-cap-box">Reset position and size</span>
          </button>
        </ActionRow>
      </Group>
      <Group
        danger
        title={
          <>
            <TriangleAlert class="size-3.75" aria-hidden="true" />
            Danger zone
          </>
        }
        description="Cannot be undone"
      >
        <ActionRow
          label="Reset all settings"
          hint={`Every setting ${SCOPE_NAMES[search().scope]}. Chats and history are kept.`}
        >
          <Link from={AdvancedRoute.fullPath} to="./reset" class={BUTTON_DANGER_FILL}>
            <span class="block text-cap-box">Reset all</span>
          </Link>
        </ActionRow>
      </Group>
      <Outlet />
    </div>
  )
}
